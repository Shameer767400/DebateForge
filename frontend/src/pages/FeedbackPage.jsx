import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../hooks/useApi';
import { useToast } from '../context/ToastContext';
import SEOHead from '../components/SEOHead';
import ConfirmModal from '../components/ConfirmModal';
import { StickySubNav } from '../components/SiteChrome';
import '../styles/theme.css';
import '../styles/feedback.css';

const CATEGORIES = [
  { value: 'review', label: 'Review' },
  { value: 'suggestion', label: 'Suggestion' },
  { value: 'feature_request', label: 'Feature Request' },
  { value: 'bug_report', label: 'Bug Report' },
];

function StarRating({ value, onChange, readonly = false }) {
  const [hover, setHover] = useState(0);
  return (
    <div className="fb-star-row">
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          className={`fb-star ${star <= (hover || value) ? 'fb-star--active' : ''}`}
          onClick={() => !readonly && onChange(star)}
          onMouseEnter={() => !readonly && setHover(star)}
          onMouseLeave={() => !readonly && setHover(0)}
          disabled={readonly}
          aria-label={`${star} star${star > 1 ? 's' : ''}`}
        >
          {star <= (hover || value) ? '★' : '☆'}
        </button>
      ))}
    </div>
  );
}

function ReviewCard({ review }) {
  return (
    <div className="fb-review-card">
      <div className="fb-review-header">
        <div className="fb-review-user">
          <div className="fb-review-avatar">
            {review.username?.[0]?.toUpperCase() || '?'}
          </div>
          <span className="fb-review-name">{review.username}</span>
        </div>
        <span className="fb-review-date">
          {new Date(review.createdAt).toLocaleDateString('en-US', {
            month: 'short', day: 'numeric', year: 'numeric',
          })}
        </span>
      </div>
      <div className="fb-review-stars">
        {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
      </div>
      <p className="fb-review-text">{review.reviewText}</p>
      {review.category && review.category !== 'review' && (
        <span className="fb-review-category">
          {review.category.replace(/_/g, ' ')}
        </span>
      )}
    </div>
  );
}

export default function FeedbackPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, loading: authLoading } = useAuth();
  const api = useApi();
  const toast = useToast();

  const [myFeedback, setMyFeedback] = useState(null);
  const [isEligible, setIsEligible] = useState(true);
  const [publicReviews, setPublicReviews] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  // Form state
  const [rating, setRating] = useState(0);
  const [reviewText, setReviewText] = useState('');
  const [category, setCategory] = useState('review');
  const [isPublic, setIsPublic] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [publicRes, statsRes] = await Promise.allSettled([
        api.get('/api/feedback/public?limit=20'),
        api.get('/api/feedback/stats'),
      ]);
      if (publicRes.status === 'fulfilled') setPublicReviews(publicRes.value.data?.feedback || []);
      if (statsRes.status === 'fulfilled') setStats(statsRes.value.data);

      if (isAuthenticated) {
        try {
          const meRes = await api.get('/api/feedback/me');
          if (meRes.data?.feedback) {
            setMyFeedback(meRes.data.feedback);
          }
          if (typeof meRes.data?.eligible === 'boolean') {
            setIsEligible(meRes.data.eligible);
          }
        } catch (err) {
          if (err.response?.status !== 404) console.error(err);
        }
      }
    } catch (err) {
      console.error('[Feedback] load error:', err);
    } finally {
      setLoading(false);
    }
  }, [api, isAuthenticated]);

  useEffect(() => {
    // Wait for auth to finish loading before fetching data
    if (!authLoading) loadData();
  }, [loadData, authLoading]);

  const populateForm = (fb) => {
    setRating(fb.rating);
    setReviewText(fb.reviewText);
    setCategory(fb.category);
    setIsPublic(fb.isPublic);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');
    if (rating < 1) {
      setFormError('Please select a star rating before submitting.');
      toast.error('Please select a rating');
      return;
    }
    if (reviewText.trim().length < 10) {
      setFormError('Review must be at least 10 characters.');
      toast.error('Review must be at least 10 characters');
      return;
    }

    setSubmitting(true);
    try {
      if (editing && myFeedback) {
        await api.put('/api/feedback/me', { rating, reviewText, category, isPublic });
        setFormSuccess('Your feedback has been updated.');
        toast.success('Feedback updated!');
      } else {
        await api.post('/api/feedback', { rating, reviewText, category, isPublic });
        setFormSuccess('Thank you! Your feedback has been submitted.');
        toast.success('Thank you for your feedback!');
      }
      setEditing(false);
      await loadData();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to submit feedback';
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setFormError('');
    try {
      await api.delete('/api/feedback/me');
      setMyFeedback(null);
      setRating(0);
      setReviewText('');
      setCategory('review');
      setIsPublic(false);
      setConfirmDeleteOpen(false);
      setFormSuccess('Your feedback has been deleted.');
      toast.success('Feedback deleted');
      await loadData();
    } catch (err) {
      setFormError('Failed to delete feedback. Please try again.');
      toast.error('Failed to delete feedback');
    } finally {
      setDeleting(false);
    }
  };

  const avgStars = stats?.averageRating ? '★'.repeat(Math.round(stats.averageRating)) + '☆'.repeat(5 - Math.round(stats.averageRating)) : '☆☆☆☆☆';

  return (
    <div className="fb-page">
      <SEOHead
        title="Community Feedback"
        description="Share your DebateForge experience, suggest features, and read reviews from fellow debaters."
        path="/feedback"
      />
      <StickySubNav
        backTo={user ? '/dashboard' : '/'}
        backLabel="← Back"
        onOpenSearch={() => window.dispatchEvent(new CustomEvent('df:open-search'))}
      />

      <div className="fb-header">
        <div className="fb-hero">
          <h1 className="fb-title">Community Feedback</h1>
          <p className="fb-subtitle">
            Share your experience, suggest features, help us improve
          </p>
        </div>
      </div>

      {/* Stats */}
      {stats && (
        <div className="fb-stats">
          <div className="fb-stat">
            <div className="fb-stat-value">
              {stats.averageRating ? stats.averageRating.toFixed(1) : '—'}
            </div>
            <div className="fb-stat-stars">{avgStars}</div>
            <div className="fb-stat-label">Average Rating</div>
          </div>
          <div className="fb-stat">
            <div className="fb-stat-value">{stats.totalCount || 0}</div>
            <div className="fb-stat-label">Total Reviews</div>
          </div>
        </div>
      )}

      <div className="fb-content">
        {/* Submission / Own Review */}
        <div className="fb-form-card">
          {authLoading ? (
            <div className="fb-signin-prompt">
              <p>Loading...</p>
            </div>
          ) : !isAuthenticated ? (
            <div className="fb-signin-prompt">
              <p>
                <Link to="/login" className="fb-signin-link">Sign in</Link> to share your feedback
              </p>
            </div>
          ) : !isEligible && !myFeedback ? (
            <div className="fb-eligibility-card">
              <div className="fb-eligibility-icon">⚔️</div>
              <h2 className="fb-form-title">Explore DebateForge First</h2>
              <p className="fb-eligibility-text">
                To keep our community reviews genuine and helpful, you can submit a review after participating in at least one debate session. Explore the lobby, try a debate with AI, and come back to share your thoughts!
              </p>
              <button
                type="button"
                className="fb-submit"
                onClick={() => navigate('/lobby')}
                style={{ maxWidth: '280px', margin: '0 auto', display: 'block' }}
              >
                Go to Debate Lobby →
              </button>
            </div>
          ) : myFeedback && !editing ? (
            <>
              <div className="fb-own-review-label">Your Feedback</div>
              <ReviewCard review={myFeedback} />
              <div className="fb-actions">
                <button className="fb-btn-edit" onClick={() => { setEditing(true); populateForm(myFeedback); setFormError(''); setFormSuccess(''); }}>
                  ✏️ Edit
                </button>
                <button className="fb-btn-delete" onClick={() => setConfirmDeleteOpen(true)}>
                  🗑️ Delete
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 className="fb-form-title">
                {editing ? 'Edit Your Feedback' : 'Share Your Experience'}
              </h2>
              {formError && (
                <div className="df-form-alert df-form-alert--error" role="alert">
                  {formError}
                </div>
              )}
              {formSuccess && (
                <div className="df-form-alert df-form-alert--success" role="status">
                  {formSuccess}
                </div>
              )}
              <form onSubmit={handleSubmit}>
                <StarRating value={rating} onChange={(val) => { setRating(val); setFormError(''); }} />

                <select
                  className="fb-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>

                <textarea
                  className="fb-textarea"
                  placeholder="Tell us about your experience with DebateForge..."
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value.slice(0, 1000))}
                  maxLength={1000}
                />
                <div className="fb-char-count">{reviewText.length}/1000</div>

                <div className="fb-toggle-row">
                  <button
                    type="button"
                    className={`fb-toggle ${isPublic ? 'fb-toggle--on' : ''}`}
                    onClick={() => setIsPublic(!isPublic)}
                    aria-label="Toggle public visibility"
                  />
                  <span>Make my review publicly visible</span>
                </div>

                <button className="fb-submit" type="submit" disabled={submitting}>
                  {submitting ? 'Submitting...' : editing ? 'Update Feedback' : 'Submit Feedback'}
                </button>

                {editing && (
                  <button
                    type="button"
                    className="fb-btn-edit"
                    style={{ width: '100%', marginTop: 10 }}
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </button>
                )}
              </form>
            </>
          )}
        </div>

        {/* Public Reviews */}
        <h2 className="fb-reviews-title">Community Reviews</h2>
        {loading ? (
          <div className="fb-empty">Loading reviews...</div>
        ) : publicReviews.length === 0 ? (
          <div className="fb-empty">
            No public reviews yet. Be the first to share your experience!
          </div>
        ) : (
          <div className="fb-reviews-grid">
            {publicReviews.map((r, i) => (
              <ReviewCard key={r._id || i} review={r} />
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmDeleteOpen}
        title="Delete Feedback?"
        message="This removes your review permanently and cannot be undone."
        confirmLabel="Delete Feedback"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}

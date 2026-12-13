import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import '../styles/profile.css';
import AnimatedPasswordInput from '../components/AnimatedPasswordInput';
import ConfirmModal from '../components/ConfirmModal';
import ThemeToggle from '../components/ThemeToggle';

const API = process.env.REACT_APP_API_URL || '';

const ACHIEVEMENTS_CATALOGUE = [
  { id: 'first_debate',      icon: '⚔️',  name: 'First Blood',      desc: 'Complete your first debate' },
  { id: 'first_blood',       icon: '🏅',  name: 'First Win',         desc: 'Win your first debate' },
  { id: '10_wins',           icon: '🏆',  name: '10 Victories',      desc: 'Win 10 debates' },
  { id: 'logic_master',      icon: '🧠',  name: 'Logic Master',      desc: 'Average score > 80 across 5 debates' },
  { id: 'no_fallacy_streak_3', icon: '🛡️', name: 'Iron Logic',       desc: '3 debates without a fallacy' },
  { id: 'evidence_king',     icon: '📚',  name: 'Evidence King',     desc: 'Evidence score > 90' },
  { id: 'comeback_king',     icon: '🔥',  name: 'Comeback King',     desc: 'Win after a losing streak' },
  { id: 'veteran',           icon: '⭐',  name: 'Veteran',           desc: '50 debates completed' },
];

function StatCard({ value, label, color }) {
  return (
    <div className="prof-stat-card">
      <div className="prof-stat-value" style={color ? { color } : {}}>
        {value ?? '—'}
      </div>
      <div className="prof-stat-label">{label}</div>
    </div>
  );
}

export default function ProfilePage() {
  const api = useApi();
  const { user, logout, refreshSession } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const fileInputRef = useRef(null);

  const [profile, setProfile] = useState(null);
  const [history, setHistory] = useState([]);
  const [fallacies, setFallacies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [confirmRemoveAvatar, setConfirmRemoveAvatar] = useState(false);
  const [removingAvatar, setRemovingAvatar] = useState(false);

  useEffect(() => {
    Promise.allSettled([
      api.get('/api/profile/me'),
      api.get('/api/profile/fallacies'),
      api.get('/api/debates/history?limit=10'),
    ]).then(([prof, fall, hist]) => {
      if (prof.status === 'fulfilled') {
        setProfile(prof.value.data);
        if (prof.value.data?.user?.profilePicUrl) {
          setAvatarUrl(prof.value.data.user.profilePicUrl);
        }
      }
      if (fall.status === 'fulfilled') setFallacies(fall.value.data?.fallacies ?? []);
      if (hist.status === 'fulfilled') setHistory(hist.value.data?.debates ?? []);
      setLoading(false);
    }).catch((err) => {
      console.error('Failed to load profile details:', err);
      toast.error('Failed to load profile details.');
    });
  }, [api, toast]);

  const profileUser = profile?.user ?? user;
  const wins = profileUser?.wins ?? 0;
  const losses = profileUser?.losses ?? 0;
  const draws = profileUser?.draws ?? 0;
  const total = profileUser?.totalDebates ?? 0;
  const elo = profileUser?.eloRating ?? 0;
  const winRate = total > 0 ? Math.round((wins / total) * 100) : 0;
  const avgScore = profile?.stats?.avgScore != null
    ? Math.round(profile.stats.avgScore)
    : '—';
  const earnedSet = new Set(profileUser?.achievements ?? []);

  const handleLogout = () => {
    navigate('/', { replace: true });
    logout();
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await api.post('/api/profile/avatar', formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      setAvatarUrl(res.data.profilePicUrl);
      await refreshSession();
      toast.success('Profile picture updated successfully!');
    } catch (err) {
      console.error('Avatar upload failed:', err);
      toast.error('Failed to upload profile picture.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setRemovingAvatar(true);
    try {
      await api.delete('/api/profile/avatar');
      setAvatarUrl(null);
      setConfirmRemoveAvatar(false);
      await refreshSession();
      toast.success('Profile picture removed.');
    } catch (err) {
      console.error('Avatar remove failed:', err);
      toast.error('Failed to remove profile picture.');
    } finally {
      setRemovingAvatar(false);
    }
  };

  /* ── Bio editing ── */
  const [bio, setBio] = useState('');
  const [editingBio, setEditingBio] = useState(false);
  const [savingBio, setSavingBio] = useState(false);

  useEffect(() => {
    if (profile?.user?.bio != null) setBio(profile.user.bio);
  }, [profile]);

  const handleSaveBio = async () => {
    setSavingBio(true);
    try {
      await api.put('/api/profile/bio', { bio });
      setEditingBio(false);
      await refreshSession();
      toast.success('Bio updated successfully!');
    } catch (err) {
      console.error('Failed to save bio:', err);
      toast.error('Failed to update bio.');
    } finally {
      setSavingBio(false);
    }
  };

  /* ── Change Password & DPDP Privacy Controls ── */
  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState({ type: '', text: '' });
  const [savingPassword, setSavingPassword] = useState(false);

  const [exportingData, setExportingData] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const handleExportMyData = async () => {
    setExportingData(true);
    try {
      const res = await api.get('/api/profile/export');
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `debateforge-my-data-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Personal data export downloaded.');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not export account data.');
    } finally {
      setExportingData(false);
    }
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    setDeleteError('');
    if (!deletePassword) {
      setDeleteError('Please enter your current password to confirm account deletion.');
      return;
    }
    if (!deleteConfirmed) {
      setDeleteError('Please confirm that you understand this action is permanent.');
      return;
    }
    setDeletingAccount(true);
    try {
      await api.delete('/api/profile/account', { data: { currentPassword: deletePassword } });
      toast.success('Your account and personal data have been permanently deleted.');
      logout();
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(err.response?.data?.error || 'Failed to delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordMsg({ type: '', text: '' });

    if (!currentPassword) {
      setPasswordMsg({ type: 'error', text: 'Current password is required' });
      return;
    }
    if (newPassword.length < 8) {
      setPasswordMsg({ type: 'error', text: 'New password must be at least 8 characters' });
      return;
    }
    if (!/(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?])/.test(newPassword)) {
      setPasswordMsg({ type: 'error', text: 'Need 1 uppercase, 1 number, and 1 special character' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordMsg({ type: 'error', text: 'Passwords do not match' });
      return;
    }

    setSavingPassword(true);
    try {
      await api.post('/api/auth/change-password', { currentPassword, newPassword });
      setPasswordMsg({ type: 'success', text: 'Password changed successfully!' });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setTimeout(() => setChangingPassword(false), 2000);
      toast.success('Password changed successfully!');
    } catch (err) {
      const errMsg = err.response?.data?.error || 'Failed to change password';
      setPasswordMsg({ type: 'error', text: errMsg });
      toast.error(errMsg);
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="prof-page">
      {/* ── Nav ── */}
      <nav className="prof-nav">
        <Link to="/lobby" className="retro-back-link">← Back to Lobby</Link>
        <div className="prof-nav-links">
          {user?.role && String(user.role).replace(/["'\\]/g, '').trim().toLowerCase() === 'admin' && (
            <Link to="/admin" className="prof-nav-link" style={{ color: 'var(--accent-user)', fontWeight: 700 }}>🛡️ Admin Dashboard</Link>
          )}
          <Link to="/dashboard" className="prof-nav-link">Dashboard</Link>
          <Link to="/leaderboard" className="prof-nav-link">Leaderboard</Link>
          <Link to="/pricing" className="prof-nav-link">Pricing</Link>
          <Link to="/feedback" className="prof-nav-link">Feedback</Link>
          <ThemeToggle compact />
          <button className="prof-logout-btn" onClick={handleLogout}>Log Out</button>
        </div>
      </nav>

      {loading ? (
        <div className="df-center" style={{ minHeight: '60vh' }}>
          <div className="df-spinner">
            <div className="df-spinner-core" />
            <div className="df-spinner-orbit" />
          </div>
        </div>
      ) : (
        <>
          {/* ── Hero ── */}
          <section className="prof-hero">
            <div className="prof-avatar-wrap">
              <div
                className={`prof-avatar ${uploading ? 'prof-avatar--uploading' : ''}`}
                role="button"
                tabIndex={0}
                aria-label="Upload or change profile picture"
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                title="Click to change profile picture"
              >
                {avatarUrl ? (
                  <img
                    src={`${API}${avatarUrl}`}
                    alt={`${profileUser?.username || 'Debater'} profile picture`}
                    className="prof-avatar-img"
                    crossOrigin="anonymous"
                  />
                ) : (
                  profileUser?.username?.[0]?.toUpperCase() ?? '?'
                )}
                <div className="prof-avatar-overlay">
                  {uploading ? '⏳' : '📷'}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  onChange={handleAvatarUpload}
                  style={{ display: 'none' }}
                />
              </div>
              {avatarUrl && (
                <button
                  className="prof-avatar-remove"
                  onClick={() => setConfirmRemoveAvatar(true)}
                  title="Remove profile picture"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="prof-hero-info">
              <h1 className="prof-username">{profileUser?.username ?? 'Debater'}</h1>
              <p className="prof-email">{profileUser?.email ?? ''}</p>
              {/* Bio display */}
              {bio && !editingBio && (
                <p className="prof-bio">{bio}</p>
              )}
              <div className="prof-elo-badge">{elo} ELO</div>
            </div>
          </section>

          {/* ── Profile Options ── */}
          <section className="prof-section">
            <h2 className="prof-section-title">Profile Options</h2>
            <div className="prof-options">
              <button
                className="prof-option-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                📷 {avatarUrl ? 'Change Profile Picture' : 'Add Profile Picture'}
              </button>
              {avatarUrl && (
                <button
                  className="prof-option-btn prof-option-btn--danger"
                  onClick={() => setConfirmRemoveAvatar(true)}
                >
                  🗑️ Remove Picture
                </button>
              )}
              <button
                className="prof-option-btn"
                onClick={() => setEditingBio(true)}
              >
                ✏️ {bio ? 'Edit Bio' : 'Add Bio'}
              </button>
              <button
                className="prof-option-btn"
                onClick={() => setChangingPassword(!changingPassword)}
              >
                🔑 Change Password
              </button>
            </div>

            {/* Bio editor */}
            {editingBio && (
              <div className="prof-bio-editor">
                <textarea
                  className="prof-bio-input"
                  value={bio}
                  onChange={(e) => setBio(e.target.value.slice(0, 200))}
                  placeholder="Write a short bio about yourself…"
                  rows={3}
                  maxLength={200}
                  autoFocus
                />
                <div className="prof-bio-footer">
                  <span className="prof-bio-count">{bio.length}/200</span>
                  <div className="prof-bio-actions">
                    <button
                      className="prof-bio-cancel"
                      onClick={() => {
                        setBio(profile?.user?.bio ?? '');
                        setEditingBio(false);
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      className="prof-bio-save"
                      onClick={handleSaveBio}
                      disabled={savingBio}
                    >
                      {savingBio ? 'Saving…' : 'Save Bio'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Change Password form */}
            {changingPassword && (
              <div className="prof-bio-editor" style={{ marginTop: '16px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <AnimatedPasswordInput
                    className="prof-bio-input"
                    placeholder="Current Password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                  <AnimatedPasswordInput
                    className="prof-bio-input"
                    placeholder="New Password (min 8, 1 upper, 1 number, 1 special)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <AnimatedPasswordInput
                    className="prof-bio-input"
                    placeholder="Confirm New Password"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
                {passwordMsg.text && (
                  <p style={{
                    margin: '8px 0 0',
                    fontSize: '0.82rem',
                    color: passwordMsg.type === 'success' ? '#4ade80' : '#ff4d6a',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    background: passwordMsg.type === 'success'
                      ? 'rgba(74, 222, 128, 0.08)'
                      : 'rgba(255, 77, 106, 0.08)',
                  }}>
                    {passwordMsg.text}
                  </p>
                )}
                <div className="prof-bio-footer" style={{ marginTop: '10px' }}>
                  <span />
                  <div className="prof-bio-actions">
                    <button
                      className="prof-bio-cancel"
                      onClick={() => {
                        setChangingPassword(false);
                        setPasswordMsg({ type: '', text: '' });
                        setCurrentPassword('');
                        setNewPassword('');
                        setConfirmNewPassword('');
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      className="prof-bio-save"
                      onClick={handleChangePassword}
                      disabled={savingPassword}
                    >
                      {savingPassword ? 'Saving…' : 'Update Password'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* ── Stats ── */}
          <section className="prof-section">
            <h2 className="prof-section-title">Stats</h2>
            <div className="prof-stats-row">
              <StatCard value={total} label="Debates" />
              <StatCard value={wins} label="Wins" color="var(--accent-user)" />
              <StatCard value={losses} label="Losses" color="#ff3366" />
              <StatCard value={draws} label="Draws" color="var(--accent-score)" />
              <StatCard value={`${winRate}%`} label="Win Rate" color="var(--accent-user)" />
              <StatCard value={avgScore} label="Avg Score" color="var(--accent-blue)" />
            </div>
            <h3 className="prof-section-subtitle" style={{ marginTop: '20px', fontSize: '0.85rem', color: 'var(--text-muted)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
              Per-Turn Averages
            </h3>
            <div className="prof-stats-row" style={{ marginTop: '10px' }}>
              <StatCard
                value={profile?.stats?.avgLogic ?? '—'}
                label="Logic"
                color="var(--accent-user)"
              />
              <StatCard
                value={profile?.stats?.avgEvidence ?? '—'}
                label="Evidence"
                color="var(--accent-blue)"
              />
              <StatCard
                value={profile?.stats?.avgClarity ?? '—'}
                label="Clarity"
                color="var(--accent-score)"
              />
            </div>
          </section>

          {/* ── Achievements ── */}
          <section className="prof-section">
            <h2 className="prof-section-title">Achievements</h2>
            <div className="prof-achievements">
              {ACHIEVEMENTS_CATALOGUE.map((a) => {
                const unlocked = earnedSet.has(a.id);
                return (
                  <div
                    key={a.id}
                    className={`prof-achievement ${unlocked ? 'prof-achievement--earned' : 'prof-achievement--locked'}`}
                    title={a.desc}
                  >
                    <span className="prof-achievement-icon">{a.icon}</span>
                    <span className="prof-achievement-name">{a.name}</span>
                    <span className="prof-achievement-desc">{a.desc}</span>
                    {!unlocked && <span className="prof-achievement-lock">🔒</span>}
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── Fallacy profile ── */}
          {fallacies.length > 0 && (
            <section className="prof-section">
              <h2 className="prof-section-title">Your Fallacy Profile</h2>
              <div className="prof-fallacies">
                {fallacies.map((f) => (
                  <div key={f.type} className="prof-fallacy-row">
                    <span className="prof-fallacy-type">
                      {f.type.replace(/_/g, ' ')}
                    </span>
                    <div className="prof-fallacy-bar-wrap">
                      <div
                        className="prof-fallacy-bar"
                        style={{ width: `${f.percentage}%` }}
                      />
                    </div>
                    <span className="prof-fallacy-pct">{f.percentage}%</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── Recent debates ── */}
          <section className="prof-section">
            <h2 className="prof-section-title">Recent Debates</h2>
            {history.length === 0 ? (
              <p className="prof-empty">No debates yet — <Link to="/lobby" className="prof-link">start one!</Link></p>
            ) : (
              <div className="prof-history">
                {history.map((d) => {
                  const id = d._id ?? d.id;
                  const resultCls =
                    d.winner === 'user' ? 'prof-result--win'
                    : d.winner === 'ai' ? 'prof-result--loss'
                    : d.winner === 'draw' ? 'prof-result--draw'
                    : '';
                  const resultLabel =
                    d.winner === 'user' ? 'Win'
                    : d.winner === 'ai' ? 'Loss'
                    : d.winner === 'draw' ? 'Draw'
                    : 'In Progress';
                  return (
                    <div key={id} className="prof-history-row">
                      <div className="prof-history-topic">
                        {d.topicSnapshot ?? '—'}
                      </div>
                      <div className="prof-history-meta">
                        <span className={`prof-side prof-side--${d.userSide}`}>
                          {d.userSide === 'for' ? '👍 For' : '👎 Against'}
                        </span>
                        <span className={`prof-result ${resultCls}`}>{resultLabel}</span>
                        {d.userFinalScore != null && (
                          <span className="prof-score">{d.userFinalScore} pts</span>
                        )}
                        <span className="prof-date">
                          {d.startedAt
                            ? new Date(d.startedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' })
                            : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* ── Community Feedback & Reviews Section ── */}
          <section className="prof-section">
            <h2 className="prof-section-title">⭐ Community Reviews & Feedback</h2>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
              padding: '12px 0'
            }}>
              <div>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.6 }}>
                  Read what other debaters are saying about DebateForge, share your own review, or suggest features after practicing.
                </p>
              </div>
              <Link
                to="/feedback"
                style={{
                  padding: '10px 22px',
                  borderRadius: '10px',
                  background: 'rgba(0, 255, 135, 0.12)',
                  border: '1px solid rgba(0, 255, 135, 0.35)',
                  color: 'var(--accent-user)',
                  textDecoration: 'none',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  transition: 'all 0.2s',
                }}
              >
                Feedback & Reviews →
              </Link>
            </div>
          </section>

          {/* ── Data & Privacy Rights (DPDP Act 2023) ── */}
          <section className="prof-section" data-testid="profile-privacy-section">
            <h2 className="prof-section-title">Data &amp; Privacy Rights (DPDP Act)</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginBottom: 14, lineHeight: 1.6 }}>
              Under India’s Digital Personal Data Protection Act, you can export your stored data, update
              cookie preferences, or permanently erase your account. Read our{' '}
              <Link to="/privacy" className="prof-link">Privacy Policy</Link> or contact our{' '}
              <Link to="/contact" className="prof-link">Grievance Officer</Link>.
            </p>
            <div className="prof-options">
              <button
                type="button"
                className="prof-option-btn"
                onClick={handleExportMyData}
                disabled={exportingData}
                data-testid="export-my-data-btn"
              >
                {exportingData ? 'Preparing JSON…' : 'Export My Data (JSON)'}
              </button>
              <button
                type="button"
                className="prof-option-btn"
                onClick={() => window.dispatchEvent(new CustomEvent('df:open-cookie-settings'))}
                data-testid="profile-cookie-settings-btn"
              >
                Cookie Preferences
              </button>
              <button
                type="button"
                className="prof-option-btn prof-option-btn--danger"
                onClick={() => {
                  setShowDeleteAccount((prev) => !prev);
                  setDeleteError('');
                }}
                data-testid="toggle-delete-account-btn"
              >
                Delete Account &amp; Data
              </button>
            </div>

            {showDeleteAccount && (
              <form
                onSubmit={handleDeleteAccount}
                className="prof-bio-editor"
                style={{ marginTop: 16 }}
                data-testid="delete-account-form"
              >
                <p style={{ margin: '0 0 10px', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Permanently deletes your profile, avatar, debate history, and feedback. Financial transaction
                  ledger IDs (if any) remain anonymized for statutory compliance.
                </p>
                <AnimatedPasswordInput
                  className="prof-bio-input"
                  aria-label="Current password to confirm deletion"
                  placeholder="Enter your current password to confirm"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <label className="df-consent-label" htmlFor="delete-account-confirm" style={{ marginTop: 10 }}>
                  <input
                    id="delete-account-confirm"
                    type="checkbox"
                    checked={deleteConfirmed}
                    onChange={(e) => setDeleteConfirmed(e.target.checked)}
                    required
                  />
                  <span>I understand this permanently erases my DebateForge account and cannot be undone.</span>
                </label>
                {deleteError && (
                  <p className="df-form-alert df-form-alert--error" role="alert">
                    {deleteError}
                  </p>
                )}
                <div className="prof-bio-footer" style={{ marginTop: 10 }}>
                  <span />
                  <div className="prof-bio-actions">
                    <button
                      type="button"
                      className="prof-bio-cancel"
                      onClick={() => {
                        setShowDeleteAccount(false);
                        setDeletePassword('');
                        setDeleteConfirmed(false);
                        setDeleteError('');
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="prof-option-btn prof-option-btn--danger"
                      disabled={deletingAccount}
                      data-testid="confirm-delete-account-btn"
                    >
                      {deletingAccount ? 'Deleting…' : 'Permanently Delete Account'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>
        </>
      )}

      <ConfirmModal
        isOpen={confirmRemoveAvatar}
        title="Remove Profile Picture?"
        message="Your current profile picture will be removed and replaced with your initials."
        confirmLabel="Remove Picture"
        busy={removingAvatar}
        onConfirm={handleRemoveAvatar}
        onCancel={() => setConfirmRemoveAvatar(false)}
      />
    </div>
  );
}

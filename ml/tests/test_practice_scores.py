import unittest
from unittest.mock import patch

from routers import scorer


class PracticeScores(unittest.TestCase):
    def marks(self, argument):
        with patch.object(scorer, "_get_nlp", return_value=None), patch.object(scorer, "_get_vader", return_value=None):
            return scorer.extract_features(argument, "Extend library hours", [])[:3]

    def test_signal_lists_do_not_beat_a_reasoned_argument(self):
        claim = self.marks("Library hours should increase because pupils cannot study in a crowded room.")
        for text in ("I am against the idea because because because because 2024 50% study research for example.",
                     "2024 50% 32 44 20 10 1 3 4 5 6 7"):
            self.assertGreater(sum(claim), sum(self.marks(text)))

    def test_embedded_words_do_not_count_as_citations(self):
        phrase = "A library near the central station helps many people {} before work."
        self.assertEqual(self.marks(phrase.format("considerably"))[1], self.marks(phrase.format("daily"))[1])

    def test_relevant_cues_in_full_sentences_are_allowed(self):
        self.assertFalse(scorer._cue_list("A city survey shows that students need an evening study space because dorms are crowded."))

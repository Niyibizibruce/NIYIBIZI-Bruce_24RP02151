import os
import unittest
from similarity_engine import build_proposal_text, compute_similarity


class SimilarityEngineTests(unittest.TestCase):
    def test_missing_fields_are_not_padded(self):
        text = build_proposal_text({"title": "Smart Irrigation", "abstract": "", "keywords": None})
        self.assertEqual(text, "Smart Irrigation")

    def test_ranks_related_proposal_higher_than_unrelated(self):
        os.environ["FYP_AI_FORCE_FALLBACK"] = "1"
        target = {
            "id": 99,
            "title": "IoT Soil Moisture Automated Irrigation System",
            "abstract": "Uses ESP32 and soil moisture sensors to automate drip irrigation on farms.",
            "problem_statement": "Manual farm irrigation wastes water.",
            "objectives": "Monitor soil moisture and control pumps.",
            "methodology": "ESP32 telemetry and relay pumps.",
            "keywords": "irrigation, soil moisture, IoT, ESP32",
        }
        candidates = [
            {
                "id": 1,
                "title": "Hotel Room Reservation and Culinary Inventory Portal",
                "abstract": "Hospitality booking platform for culinary supplies and guest rooms.",
                "problem_statement": "Paper hotel bookings cause double reservations.",
                "objectives": "Digitize hotel room division.",
                "methodology": "React and MySQL web app.",
                "keywords": "hotel, culinary, booking",
            },
            {
                "id": 2,
                "title": "IoT-Based Automated Soil Moisture Irrigation System for Smallholder Farms",
                "abstract": "Automated drip irrigation using soil moisture sensors and ESP32 microcontrollers.",
                "problem_statement": "Manual irrigation wastes water.",
                "objectives": "Measure soil moisture and automate valve control.",
                "methodology": "ESP32, moisture sensors, relay module.",
                "keywords": "irrigation, soil moisture, IoT, ESP32",
            },
        ]
        result = compute_similarity(target, candidates, top_k=5)
        self.assertEqual(len(result["matches"]), 2)
        self.assertEqual(result["matches"][0]["matched_project_id"], 2)
        self.assertGreater(
            result["matches"][0]["similarity_score"],
            result["matches"][1]["similarity_score"],
        )


if __name__ == "__main__":
    unittest.main()

from app.datasets import FEATURES, generate_dataset, reviewed_dataset, observed_sequences
from app.trainers import train_module, predict
import pytest

def test_datasets_are_reproducible():
    first = generate_dataset("GHOSTTRACE", 120, 2026)
    second = generate_dataset("GHOSTTRACE", 120, 2026)
    assert first[2] == second[2]

def test_specialized_trainers_emit_probabilities():
    for module in FEATURES:
        result = train_module(module, 120, 2026)
        probability, explanation = predict(result.bundle, dict(zip(FEATURES[module], [.9] * len(FEATURES[module]))))
        assert 0 <= probability <= 1
        assert explanation


def test_edgearmor_default_training_passes_holdout_gate():
    result = train_module("EDGEARMOR", 800, 1701)
    assert result.metrics["precision"] >= .90
    assert result.metrics["recall"] >= .85


def test_reviewed_dataset_requires_complete_features_and_both_labels():
    values, labels, _ = generate_dataset("GHOSTTRACE", 120, 2026)
    samples = [{"features": dict(zip(FEATURES["GHOSTTRACE"], row.tolist())), "label": int(label), "simulated": True} for row, label in zip(values, labels)]
    reviewed_values, reviewed_labels, digest = reviewed_dataset("GHOSTTRACE", samples)
    assert reviewed_values.shape == (120, 6)
    assert reviewed_labels.sum() > 20
    assert len(digest) == 64
    result = train_module("GHOSTTRACE", 120, 2026, samples)
    assert result.simulated is True
    with pytest.raises(ValueError, match="features or label"):
        reviewed_dataset("GHOSTTRACE", [{**sample, "features": {}} for sample in samples])


def test_observed_sequences_use_only_earlier_rows_for_the_same_vessel():
    import numpy as np
    values = np.asarray([[.1], [.8], [.2], [.9]], dtype=np.float32)
    sequence = observed_sequences(values, ["A", "B", "A", "B"], 3)
    assert np.allclose(sequence[:, :, 0], [[.1, .1, .1], [.8, .8, .8], [.1, .1, .2], [.8, .8, .9]])

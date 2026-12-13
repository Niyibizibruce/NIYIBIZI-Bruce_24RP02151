import math
import os
import re
from collections import Counter

STOP_WORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "using", "based",
    "system", "project", "will", "are", "can", "their", "which", "have", "has",
    "not", "all", "our", "use", "used", "through", "between", "such", "more",
}

_MODEL = None
_MODEL_TRIED = False


def build_proposal_text(proposal: dict) -> str:
    """Concatenate available proposal fields without padding missing values (Section 15.3)."""
    fields = [
        proposal.get("title"),
        proposal.get("abstract"),
        proposal.get("problem_statement"),
        proposal.get("objectives"),
        proposal.get("methodology"),
        proposal.get("keywords"),
    ]
    return "\n".join(str(v).strip() for v in fields if v and str(v).strip())


def _load_sentence_transformer():
    global _MODEL, _MODEL_TRIED
    if _MODEL_TRIED:
        return _MODEL
    _MODEL_TRIED = True
    if os.environ.get("FYP_AI_FORCE_FALLBACK") == "1":
        return None
    try:
        from sentence_transformers import SentenceTransformer

        model_id = os.environ.get("SENTENCE_TRANSFORMER_MODEL", "all-MiniLM-L6-v2")
        _MODEL = SentenceTransformer(model_id)
    except Exception:
        _MODEL = None
    return _MODEL


def _tokenize_with_bigrams(text: str) -> list[str]:
    words = [
        w
        for w in re.findall(r"[a-z0-9]+", text.lower())
        if len(w) > 2 and w not in STOP_WORDS
    ]
    bigrams = [f"{words[i]}_{words[i + 1]}" for i in range(len(words) - 1)]
    return words + bigrams


def _tfidf_cosine_scores(target_text: str, candidate_texts: list[str]) -> list[float]:
    docs = [_tokenize_with_bigrams(target_text)] + [
        _tokenize_with_bigrams(t) for t in candidate_texts
    ]
    n_docs = len(docs)
    df: Counter[str] = Counter()
    for tokens in docs:
        for term in set(tokens):
            df[term] += 1

    def vectorize(tokens: list[str]) -> tuple[dict[str, float], float]:
        tf = Counter(tokens)
        total = max(len(tokens), 1)
        vec: dict[str, float] = {}
        norm_sq = 0.0
        for term, count in tf.items():
            idf = math.log((n_docs + 1) / (df[term] + 1)) + 1.0
            weight = (count / total) * idf
            vec[term] = weight
            norm_sq += weight * weight
        return vec, math.sqrt(norm_sq) or 1.0

    target_vec, target_norm = vectorize(docs[0])
    scores: list[float] = []
    for cand_tokens in docs[1:]:
        cand_vec, cand_norm = vectorize(cand_tokens)
        dot = sum(w * cand_vec[t] for t, w in target_vec.items() if t in cand_vec)
        score = max(0.0, min(1.0, dot / (target_norm * cand_norm)))
        scores.append(round(score, 4))
    return scores


def compute_similarity(target: dict, candidates: list[dict], top_k: int = 5) -> dict:
    if not candidates:
        return {
            "model_name": "none",
            "model_version": "1.0",
            "matches": [],
        }

    target_text = build_proposal_text(target)
    candidate_texts = [build_proposal_text(c) for c in candidates]

    model = _load_sentence_transformer()
    if model is not None:
        embeddings = model.encode(
            [target_text] + candidate_texts,
            normalize_embeddings=True,
        )
        t_vec = embeddings[0]
        scores = []
        for idx in range(len(candidates)):
            c_vec = embeddings[idx + 1]
            # Normalized embeddings => dot product equals cosine similarity
            cos = float((t_vec * c_vec).sum())
            scores.append(round(max(0.0, min(1.0, cos)), 4))
        model_name = os.environ.get("SENTENCE_TRANSFORMER_MODEL", "all-MiniLM-L6-v2")
        model_version = "sentence-transformers"
    else:
        scores = _tfidf_cosine_scores(target_text, candidate_texts)
        model_name = "tfidf-bigram-cosine-fallback"
        model_version = "1.0"

    ranked = sorted(
        (
            {
                "matched_project_id": cand["id"],
                "similarity_score": score,
            }
            for cand, score in zip(candidates, scores)
        ),
        key=lambda item: item["similarity_score"],
        reverse=True,
    )

    return {
        "model_name": model_name,
        "model_version": model_version,
        "matches": ranked[: max(1, int(top_k))],
    }

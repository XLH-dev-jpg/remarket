"""Optional local Chroma + all-MiniLM-L6-v2 retrieval adapter.

The public demo works without these optional packages or a private knowledge base.
"""
from __future__ import annotations

import os
from pathlib import Path
from typing import Any

_MODEL = None
_CLIENT = None


def _load() -> tuple[Any, Any]:
    global _MODEL, _CLIENT
    if _MODEL is None or _CLIENT is None:
        try:
            import chromadb
            from sentence_transformers import SentenceTransformer
        except ImportError as exc:
            raise RuntimeError("RAG extras missing; install requirements-rag.txt") from exc
        persist_dir = os.getenv("CHROMA_PERSIST_DIR", "data/private/chroma")
        if not Path(persist_dir).exists():
            raise RuntimeError("Chroma directory not found")
        model_name = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
        _MODEL = SentenceTransformer(model_name)
        _CLIENT = chromadb.PersistentClient(path=persist_dir)
    return _MODEL, _CLIENT


def retrieve_goods(query: str, top_k: int = 60) -> list[str] | None:
    """Return ranked IDs from goods_kb; None means use the full catalog."""
    try:
        model, client = _load()
        collection = client.get_collection("goods_kb")
        vector = model.encode([query], normalize_embeddings=True).tolist()
        result = collection.query(query_embeddings=vector, n_results=max(1, top_k))
        return [str(value) for value in (result.get("ids") or [[]])[0]]
    except Exception:
        # Optional retrieval must never make the basic demo unavailable.
        return None


def retrieve_similar_requirements(query: str, top_k: int = 3) -> list[dict[str, Any]]:
    try:
        model, client = _load()
        collection = client.get_collection("user_req_kb")
        vector = model.encode([query], normalize_embeddings=True).tolist()
        result = collection.query(query_embeddings=vector, n_results=max(1, top_k), include=["documents", "metadatas", "distances"])
        rows = []
        ids = (result.get("ids") or [[]])[0]
        docs = (result.get("documents") or [[]])[0]
        metas = (result.get("metadatas") or [[]])[0]
        distances = (result.get("distances") or [[]])[0]
        for idx, value in enumerate(ids):
            rows.append({"id": value, "query": docs[idx] if idx < len(docs) else "", "metadata": metas[idx] if idx < len(metas) else {}, "distance": distances[idx] if idx < len(distances) else None})
        return rows
    except Exception:
        return []

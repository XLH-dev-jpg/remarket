#!/usr/bin/env python3
"""Build optional dual Chroma collections from local, licensed data."""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def chunks(values, size):
    for start in range(0, len(values), size):
        yield values[start : start + size]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--goods", type=Path, required=True, help="cleaned product JSON array")
    parser.add_argument("--requirements", type=Path, default=Path("data/demo-queries.json"))
    parser.add_argument("--persist-dir", type=Path, default=Path("data/private/chroma"))
    parser.add_argument("--model", default="sentence-transformers/all-MiniLM-L6-v2")
    parser.add_argument("--batch-size", type=int, default=128)
    args = parser.parse_args()

    try:
        import chromadb
        from sentence_transformers import SentenceTransformer
    except ImportError as exc:
        raise SystemExit("Install optional dependencies first: pip install -r requirements-rag.txt") from exc

    goods = json.loads(args.goods.read_text(encoding="utf-8"))
    requirements = json.loads(args.requirements.read_text(encoding="utf-8"))
    if not isinstance(goods, list) or not isinstance(requirements, list):
        raise SystemExit("Both input files must contain JSON arrays")
    model = SentenceTransformer(args.model)
    client = chromadb.PersistentClient(path=str(args.persist_dir))
    goods_collection = client.get_or_create_collection("goods_kb", metadata={"hnsw:space": "cosine"})
    req_collection = client.get_or_create_collection("user_req_kb", metadata={"hnsw:space": "cosine"})

    for batch in chunks(goods, args.batch_size):
        documents = ["；".join(str(item.get(key, "")) for key in ("name", "cat", "brand", "cond", "description", "risk", "features")) for item in batch]
        ids = [str(item["id"]) for item in batch]
        embeddings = model.encode(documents, normalize_embeddings=True).tolist()
        metadatas = [{"category": str(item.get("cat", "")), "brand": str(item.get("brand", "")), "price": float(item.get("price", 0)), "condition": str(item.get("cond", ""))} for item in batch]
        goods_collection.upsert(ids=ids, documents=documents, embeddings=embeddings, metadatas=metadatas)

    for batch in chunks(requirements, args.batch_size):
        documents = [str(item.get("query", "")) for item in batch]
        ids = [str(item["id"]) for item in batch]
        embeddings = model.encode(documents, normalize_embeddings=True).tolist()
        metadatas = [{"scenario": str(item.get("scenario", ""))} for item in batch]
        req_collection.upsert(ids=ids, documents=documents, embeddings=embeddings, metadatas=metadatas)

    print(f"Built goods_kb={goods_collection.count()} and user_req_kb={req_collection.count()} at {args.persist_dir}")
    print("Keep the persisted database private unless the source dataset licence explicitly permits redistribution.")


if __name__ == "__main__":
    main()

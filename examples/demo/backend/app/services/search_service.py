from __future__ import annotations

import logging
import os
from collections.abc import Iterable
from typing import Any

import chromadb
from llama_index.core import Document, VectorStoreIndex, Settings
from llama_index.core.storage.storage_context import StorageContext
from llama_index.core.vector_stores import ExactMatchFilter, MetadataFilters
from llama_index.vector_stores.chroma import ChromaVectorStore
from app.utils.llm_factory import llm_factory

logger = logging.getLogger(__name__)

class SearchService:
    def __init__(self) -> None:
        self.chroma_db_dir = os.path.join(os.path.dirname(__file__), "..", "..", "chroma_db")
        os.makedirs(self.chroma_db_dir, exist_ok=True)
        self.chroma_client = chromadb.PersistentClient(path=self.chroma_db_dir)

        Settings.embed_model = llm_factory.embedding_model
        
        # In-memory cache for LlamaIndex instances
        self._indices: dict[str, VectorStoreIndex] = {}

    def _get_index(self, index_name: str) -> VectorStoreIndex:
        if index_name in self._indices:
            return self._indices[index_name]

        # Get or create Chroma collection
        chroma_collection = self.chroma_client.get_or_create_collection(index_name)
        
        # Create vector store and storage context
        vector_store = ChromaVectorStore(chroma_collection=chroma_collection)
        storage_context = StorageContext.from_defaults(vector_store=vector_store)
        
        # Instantiate VectorStoreIndex (it will load from vector store if data exists)
        index = VectorStoreIndex.from_vector_store(
            vector_store,
            storage_context=storage_context,
        )
        self._indices[index_name] = index
        return index

    def setup_indexer_pipeline(self, index_name: str, container_name: str = None, container_query: str = None, use_split_skill: bool = True, include_loan_id: bool = True) -> None:
        # No longer needed for LlamaIndex/ChromaDB. Kept for backwards compatibility.
        # This will just ensure the index is initialized.
        self._get_index(index_name)

    def get_search_client(self, index_name: str) -> Any:
        return self._get_index(index_name)

    def upload_chunks(self, index_name: str, documents: Iterable[dict[str, Any]]) -> None:
        index = self._get_index(index_name)
        
        llama_docs = []
        for doc in documents:
            metadata = {
                "id": doc.get("id", ""),
                "loanId": doc.get("loanId", ""),
                "docType": doc.get("docType", ""),
                "documentUrl": doc.get("documentUrl", "")
            }
            # Remove empty metadata fields
            metadata = {k: v for k, v in metadata.items() if v}
            
            llama_doc = Document(
                text=doc.get("content", ""),
                metadata=metadata,
                id_=doc.get("id") # Use provided id if available
            )
            llama_docs.append(llama_doc)
            
        if llama_docs:
            for doc in llama_docs:
                index.insert(doc)
            logger.info(f"Uploaded {len(llama_docs)} chunks to index {index_name}")

    def search(self, index_name: str, query: str, filter_str: str = None, top: int = 5) -> list[dict[str, Any]]:
        index = self._get_index(index_name)
        
        # Convert filter_str to MetadataFilters if needed.
        # For this basic migration, we handle exact match on loanId or documentUrl if passed like "loanId eq 'xyz'"
        filters = None
        if filter_str:
            try:
                # Basic parsing for "field eq 'value'"
                if " eq " in filter_str:
                    parts = filter_str.split(" eq ")
                    key = parts[0].strip()
                    val = parts[1].strip().strip("'").strip('"')
                    filters = MetadataFilters(filters=[ExactMatchFilter(key=key, value=val)])
            except Exception as e:
                logger.warning(f"Failed to parse filter_str: {filter_str}. Error: {e}")

        retriever = index.as_retriever(similarity_top_k=top, filters=filters)
        nodes = retriever.retrieve(query)
        
        search_data = []
        for node in nodes:
            search_data.append({
                "id": node.node_id,
                "content": node.get_text(),
                "loanId": node.metadata.get("loanId"),
                "docType": node.metadata.get("docType"),
                "documentUrl": node.metadata.get("documentUrl"),
            })
        return search_data

    def delete_documents_by_url(self, index_name: str, document_url: str) -> None:
        try:
            collection = self.chroma_client.get_collection(index_name)
            collection.delete(where={"documentUrl": document_url})
        except Exception as e:
            logger.warning(f"Error deleting indexed documents for URL {document_url}: {e}")

    def delete_documents_by_loan_id(self, index_name: str, loan_id: str) -> None:
        try:
            collection = self.chroma_client.get_collection(index_name)
            collection.delete(where={"loanId": loan_id})
        except Exception as e:
            logger.warning(f"Error deleting indexed documents for loanId {loan_id}: {e}")

    def has_documents(self, index_name: str) -> bool:
        try:
            collection = self.chroma_client.get_collection(index_name)
            return collection.count() > 0
        except Exception:
            return False

    def delete_index(self, index_name: str, max_retries: int = 3) -> None:
        try:
            self.chroma_client.delete_collection(index_name)
            if index_name in self._indices:
                del self._indices[index_name]
        except ValueError:
            pass # Collection does not exist
        except Exception as e:
            raise RuntimeError(f"Failed to delete index '{index_name}': {e}") from e

    def cleanup_pipeline(self, index_name: str) -> None:
        self.delete_index(index_name)
        logger.info(f"Deleted index '{index_name}'")

if __name__ == "__main__":
    search_svc = SearchService()
    results = search_svc.search(index_name="ui-examples", query="form")
    print(results)
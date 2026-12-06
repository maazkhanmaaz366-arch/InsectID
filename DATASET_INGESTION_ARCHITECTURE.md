# InsectID Dataset Ingestion & Workload Balancer Architecture

> **Quick Reference Document**  
> This file documents the complete architecture, pipeline flow, file locations, performance optimizations, and deduplication logic implemented for the InsectID dataset ingestion system. Read this file to understand the system without needing to search the codebase.

---

## 1. System Overview & Architecture Flow

The dataset ingestion system enables administrators to upload folders or archives containing hundreds of insect images (single species or multi-class subfolders). It processes them through the exact identification vision pipeline, computes BioCLIP-2 embeddings, deduplicates records, and commits vectors safely to Qdrant without blocking live user identifications or freezing the browser.

```mermaid
graph TD
    A[Admin Folder / Archive Upload] -->|JSZip STORE Mode: 2-3s| B[Frontend Archive Creation]
    B -->|POST /api/admin/species/ingest or ingest-batch| C[FastAPI Admin Router]
    C -->|Magic-Byte Inspection: ZIP / TAR / RAR Detection| D[Archive Extractor]
    D -->|Non-blocking asyncio.create_task| E[Background Ingestion Service]
    E --> F[Early Image Downscale: max 1280px]
    F --> G[Adaptive Preprocessing & OpenCV Bilateral]
    G --> H[YOLO Insect Detection & Crop]
    H --> I[BioCLIP-2 768-dim Embedding]
    I -->|Workload Balancer Priority Check| J{Live User Scanning?}
    J -->|Yes: Yield Lock & Pause| K[User Request Priority 100%]
    J -->|No: Micro-batch Chunks of 32| L[Thread-Safe Qdrant Upsert]
    L --> M[MongoDB Metadata Sync]
    E -.->|Global Floating Progress Tracker| N[Frontend Across Any Page]
```

---

## 2. File Map & Key Responsibilities

| File Path | Core Responsibility | Key Functions / Components |
| :--- | :--- | :--- |
| [`backend_app/api/insects/ingestion_service.py`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/backend_app/api/insects/ingestion_service.py) | End-to-end dataset processing service | `inspect_archive_format`, `extract_images_from_archive`, `extract_multilabel_images_from_archive`, `process_dataset_job`, `process_batch_dataset_group` |
| [`backend_app/core/workload_balancer.py`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/backend_app/core/workload_balancer.py) | Dynamic prioritization between live inference and bulk ingestion | `user_inference_priority` context manager, `throttle_if_needed`, `cleanup_memory` |
| [`backend_app/api/admin/router.py`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/backend_app/api/admin/router.py) | Administrative API endpoints | `start_species_ingestion`, `start_multi_label_ingestion_batch`, `get_active_ingestion_job`, `check_species_duplicates` |
| [`backend_app/api/insects/router.py`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/backend_app/api/insects/router.py) | Public insect identification | Wrapped with `workload_balancer.user_inference_priority()` |
| [`frontend_app/src/components/admin/DatasetIngestionAdmin.jsx`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/frontend_app/src/components/admin/DatasetIngestionAdmin.jsx) | Admin 3-step bulk ingestion hub | Drag-and-drop folder parser, JSZip packaging, multi-class preview & conflict policy UI |
| [`frontend_app/src/components/admin/QdrantSpeciesModal.jsx`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/frontend_app/src/components/admin/QdrantSpeciesModal.jsx) | Qdrant vector database inspector | Searchable modal listing all species currently indexed with vector counts and dimensions |
| [`frontend_app/src/components/admin/BackgroundIngestionTracker.jsx`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/frontend_app/src/components/admin/BackgroundIngestionTracker.jsx) | Global persistent progress tracker | Floating status pill mounted in `Layout.jsx` that persists across all routes |
| [`frontend_app/src/components/Layout.jsx`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/frontend_app/src/components/Layout.jsx) | Root app layout | Mounts `<BackgroundIngestionTracker />` globally |

---

## 3. Speed & Performance Optimizations

### A. Frontend JSZip `STORE` Packaging (~3 min $\rightarrow$ 2–3 seconds)
* **Problem:** Browsers default to `DEFLATE` compression when calling `JSZip.generateAsync()`. Since camera photos (`.jpg`, `.png`, `.webp`) are already compressed, compressing them again in a single JavaScript CPU thread caused 100% CPU lockup and froze the page for 2–4 minutes.
* **Solution:** Configured `STORE` mode with streaming:
  ```javascript
  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'STORE',  // No re-compression, instant archive packaging
    streamFiles: true,
  });
  ```

### B. AI Pipeline Early Image Downscaling (~600ms $\rightarrow$ ~25ms per image)
* **Problem:** Photos taken on modern smartphones are 12MP to 48MP ($4000\times3000$ or higher). Running edge-preserving OpenCV Bilateral filtering (`cv2.bilateralFilter`) and CLAHE on raw 12MP images took 500–1000ms per image.
* **Solution:** Downscale any image exceeding 1280px using `cv2.INTER_AREA` immediately upon decoding:
  ```python
  # High-resolution early downscale
  h_orig, w_orig = orig_bgr.shape[:2]
  max_dim = max(h_orig, w_orig)
  if max_dim > 1280:
      scale = 1280.0 / float(max_dim)
      new_w = max(1, int(round(w_orig * scale)))
      new_h = max(1, int(round(h_orig * scale)))
      orig_bgr = cv2.resize(orig_bgr, (new_w, new_h), interpolation=cv2.INTER_AREA)
  ```
  *Pixel volume drops by ~85–90%*, cutting bilateral filtering to ~25ms while retaining 100% fidelity for YOLO (640px) and BioCLIP-2 crops (224px).

### C. Qdrant Micro-Batching & Lock Yielding
* Bulk vectors are upserted in micro-batches of **32 vectors**:
  ```python
  chunk_size = 32
  for c_start in range(0, len(prepared_points), chunk_size):
      chunk = prepared_points[c_start : c_start + chunk_size]
      await loop.run_in_executor(None, model_manager.safe_upsert, COLLECTION_NAME, chunk, True)
      await asyncio.sleep(0.01)  # Yields event loop and lock to live identifications
  ```

---

## 4. Archive Format Handling & RAR Magic-Byte Detection

Python's standard library cannot decompress proprietary `.rar` archives (RAR is a proprietary compression format requiring non-standard unrar binary libraries).

To prevent unhandled 500 crashes when users upload `.rar` or `.7z` files:
1. **Magic-Byte Signature Verification:**
   - `b"Rar!"` $\rightarrow$ Catches RAR archives. Returns HTTP 400:
     > *"Uploaded file is a RAR archive. RAR is a proprietary archive format and cannot be unpacked directly. Please compress your dataset folder as a standard .ZIP (or .tar.gz) and re-upload."*
   - `b"7z\xbc\xaf"` $\rightarrow$ Catches 7-Zip archives with guidance to use `.zip`.
   - `b"PK\x03\x04"` or `zipfile.is_zipfile()` $\rightarrow$ Processed as ZIP.
   - `b"\x1f\x8b"` or `tarfile.is_tarfile()` $\rightarrow$ Processed natively using Python's `tarfile`.
2. **Supported Formats:** `.zip`, `.tar.gz`, `.tar`, `.tgz`.

---

## 5. Deduplication & Conflict Resolution

### A. Idempotent Point IDs via SHA-256 & UUIDv5
Every vector Point ID is generated deterministically from the species slug and the content hash of the 224px square crop:
```python
crop_bytes = best_crop["crop_bgr"].tobytes()
img_hash = hashlib.sha256(crop_bytes).hexdigest()
point_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{species_slug}:{img_hash}"))
```
* If the exact same image is ingested twice, it maps to the exact same Point ID, guaranteeing no phantom duplicate vectors.

### B. Three Conflict Policies
Administrators choose how existing dataset vectors are handled:
1. `append` (Default - Smart Merge): Adds new vectors. If an identical photo exists, it overwrites the existing vector in place without duplicating count.
2. `replace` (Wipe & Reindex): Calls `safe_delete_species_points(species_slug)` to wipe previous vectors before indexing the new dataset cleanly.
3. `skip`: If the species already has indexed vectors in Qdrant, skips processing and leaves existing vectors untouched.

---

## 6. Workload & Priority Balancer

Located in [`backend_app/core/workload_balancer.py`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/backend_app/core/workload_balancer.py):
* **Live User Priority:** Identification endpoint `/api/insects/identify` enters `user_inference_priority()`, incrementing `active_user_inferences`.
* **Background Throttle:** Ingestion calls `throttle_if_needed()`. If `active_user_inferences > 0`, ingestion pauses up to 10 seconds to give real-time users 100% GPU/CPU priority.
* **Memory Governor:** Every 25 images, `cleanup_memory()` invokes Python garbage collection and clears PyTorch CUDA/MPS cache.

---

## 7. Persistent Tracking Across Navigation

1. **Global Floating Pill (`BackgroundIngestionTracker.jsx`):**
   - Mounted inside `Layout.jsx`.
   - Periodically queries `GET /api/admin/species/ingest/active`.
   - Shows active species name, progress percent, and phase.
   - Remains visible as the admin clicks to History, Common Insects, Dashboard, etc.
2. **Step 3 Auto-Resume (`DatasetIngestionAdmin.jsx`):**
   - Active batch metadata is saved in browser `localStorage`.
   - On page mount or reload, it checks `checkForActiveIngestionJob()` and restores Step 3 live progress immediately without resetting to Step 1.
3. **Route Order Gotcha:**
   - In [`backend_app/api/admin/router.py`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/backend_app/api/admin/router.py), `/api/admin/species/ingest/active` is defined **before** `/api/admin/species/ingest/{job_id}` to prevent FastAPI route matching collision.

---

## 8. Common Admin & Dev Commands

```bash
# Start backend and frontend together locally
./start_local.bat

# Backend runs on:
http://127.0.0.1:8001

# Frontend runs on:
http://127.0.0.1:5173

# Check active ingestion jobs via curl
curl -H "Authorization: Bearer <TOKEN>" http://127.0.0.1:8001/api/admin/species/ingest/active

# Verify frontend build
cd frontend_app
npm run build
```

---

## 9. Batch Completion Lifecycle & Audit History

1. **State Cleanup Upon Completion (`ingestion_service.py`):**
   - When all species finish in a batch, `groups_coll.update_one` sets:
     - `status: "completed"` (or `"partial"` if any failed)
     - `progress_percent: 100.0`
     - `current_species: None`
     - `$unset: { current_image_idx: "", current_total_images: "" }`
2. **Per-Species Child Audit Jobs (`species_ingestion_jobs`):**
   - Each completed species inside a batch is recorded into `species_ingestion_jobs` with `job_id: job_{batch_id}_{idx}`, `batch_id`, indexed vectors count, and duplicate metrics.
3. **Combined Ingestion Audit Explorer (`router.py: list_species_ingestion_jobs`):**
   - Combines both standalone jobs and multi-label batch groups, sorting chronologically by `created_at` / `finished_at`.
   - `DatasetIngestionAdmin.jsx` displays the audit table with completed green status badges, deduplicated vector counts, and timestamps.
4. **Clean UI Completion State (`DatasetIngestionAdmin.jsx`):**
   - When `isCompleted` is true (`status === 'completed'` or `completed_species >= total_labels` at 100%):
     - Clears the active spinner and "Currently Ingesting" label.
     - Replaces execution title with `✓ Batch Ingestion Completed Successfully!`.
     - Switches terminal stream badge from pulsing `Real-time` to solid `Finished`.
     - Hides the Cancel button and provides `Start Another Dataset Batch`.


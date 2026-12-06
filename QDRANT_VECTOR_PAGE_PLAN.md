# Qdrant Vector DB & Index Explorer Page Plan

> **Status:** Saved for Future Implementation  
> **Target Module:** Admin Workspace (`/admin`)  
> **Proposed Tab Name:** `Qdrant Vector DB` (`qdrant-vectors`)  
> **Created:** October 12, 2026  

---

## 1. Executive Summary

This plan outlines the architecture, UI layout, visual charts, and API endpoints for a dedicated full-page **Qdrant Vector DB & Index Explorer** in the Admin Workspace. 

Instead of relying solely on small popup modals, this dedicated page gives administrators a comprehensive command center to inspect:
1. **Engine Health & Qdrant Telemetry:** Collection status, segment allocations, cosine similarity distance metric, vector dimensions (768-dim FP32), and storage paths.
2. **Visual Graphs & Storage Architecture:**
   - Vector points distribution bar chart per species.
   - Taxonomic order vector cluster breakdown (*Hymenoptera*, *Diptera*, *Araneae*, *Hemiptera*, etc.).
   - Visual architecture diagram of the BioCLIP-2 768-dim embedding pipeline and HNSW graph indexing structure.
3. **Comprehensive Searchable Vector Catalog:**
   - Full table of all indexed species in Qdrant with thumbnail crops, common/scientific names, slugs, exact vector counts, and percentage of collection.
   - Interactive payload inspector drawer displaying stored point metadata (`image_sha256`, `crop_filepath`, `confidence`, `native_bbox`, etc.).
4. **Maintenance & Quick Actions:**
   - Direct jump to AI Dataset Ingestion Hub.
   - Instant telemetry refresh.

---

## 2. Wireframe & Visual Layout

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│  [Database Icon] Qdrant Vector Database Explorer  [insects_bioclip2]  [Operational ✓]   │
│  Engine: Local Embedded Qdrant · Model: BioCLIP-2 ViT-L/14 · Lock: Safe RLock Threaded │
├────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                        │
│  [ Total Vector Points ]   [ Indexed Species ]   [ Distance Metric ]   [ Dimension ]   │
│       5,298 points             20 / 20 (100%)          Cosine              768-dim     │
│                                                                                        │
├───────────────────────────────────────────┬────────────────────────────────────────────┤
│  📊 Vector Distribution by Species        │  🧬 Vector Space & Storage Diagram         │
│  - Texas Leafcutter Ant  ███████ 335 pts  │  • YOLO Crop: 224x224 square crop          │
│  - Sydney Funnel-Web     ████    178 pts  │  • BioCLIP-2: 768-dim normalized embedding │
│  - Yellow Fever Mosquito ████████ 396 pts │  • UUIDv5: dns:{species}:{sha256}          │
│  - Horizontal meter bars & % share        │  • HNSW Index: M=16, ef_construct=100      │
│                                           │  • Order Breakdown: Diptera 45%, etc.      │
├───────────────────────────────────────────┴────────────────────────────────────────────┤
│  🔍 Indexed Species Vector Explorer & Payload Index Table                              │
│  [ Search species or slug... ] [ Filter by Order: All ▼ ] [ Filter by Danger: All ▼ ]  │
│  ┌────────┬──────────────────────┬──────────────┬──────────────┬────────────┬────────┐ │
│  │ Crop   │ Species Name & Slug  │ Order / Risk │ Vector Count │ ID Scheme  │ Action │ │
│  ├────────┼──────────────────────┼──────────────┼──────────────┼────────────┼────────┤ │
│  │ [img]  │ Texas Leafcutter Ant │ Hymenoptera  │ 335 (6.3%)   │ RFC UUIDv5 │ [View] │ │
│  │        │ slug: atta-texana    │ Structural   │              │            │        │ │
│  ├────────┼──────────────────────┼──────────────┼──────────────┼────────────┼────────┤ │
│  │ [img]  │ Sydney Funnel-Web    │ Araneae      │ 178 (3.4%)   │ RFC UUIDv5 │ [View] │ │
│  │        │ slug: atrax-robustus │ High Risk    │              │            │        │ │
│  └────────┴──────────────────────┴──────────────┴──────────────┴────────────┴────────┘ │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Backend Endpoints Architecture

### A. Current Endpoints (Already Implemented)
- **`GET /api/admin/qdrant/stats`**  
  Returns total points count, vectors dimension, indexed species count, and total catalog count.
- **`GET /api/admin/qdrant/species`**  
  Returns the complete list of indexed species with exact vector counts, common names, scientific names, danger levels, slugs, and sample crop images.

### B. Planned Endpoints for this Feature
- **`GET /api/admin/qdrant/species/{slug}/sample`**  
  Retrieves a representative vector point payload directly from Qdrant for the given species.
  ```json
  {
    "point_id": "c138f0d8-118f-5ba7-873b-554c379bf977",
    "species": "atta-texana",
    "common_name": "Texas Leafcutter Ant",
    "scientific_name": "Atta texana",
    "vector_dim": 768,
    "payload": {
      "crop_filepath": "curated_bioclip_qdrant_dataset/atta-texana/atta-texana_00001_a9f1b4.jpg",
      "image_sha256": "a9f1b4c3e8...",
      "detection_confidence": 0.92,
      "native_bbox": [120.0, 85.0, 410.0, 390.0],
      "order": "Hymenoptera",
      "family": "Formicidae",
      "genus": "Atta",
      "danger_profile": "Structural Hazard"
    }
  }
  ```
- **`GET /api/admin/qdrant/clusters`**  
  Returns vector distribution statistics aggregated by taxonomic orders (*Diptera*, *Hymenoptera*, *Coleoptera*, etc.) to power visual distribution graphs.

---

## 4. Frontend Component Breakdown

### A. New File: `frontend_app/src/components/admin/QdrantVectorDatabaseAdmin.jsx`
Main page component containing:
1. **Engine Banner:** Status pills (`Operational`, `Qdrant Embedded Engine`, `insects_bioclip2`).
2. **Telemetry Bento Cards (4 cards):**
   - Total Vector Points (e.g. 5,298).
   - Indexed Species Coverage (e.g. 20/20 · 100%).
   - Vector Embedding Dimension (768-dim normalized FP32).
   - Distance Metric (Cosine similarity).
3. **Charts & Visualization Section (2 columns):**
   - **Column 1: Species Vector Distribution Bar Chart** (Ranked list with styled progress bars, vector counts, and percentages).
   - **Column 2: Storage & Index Architecture Blueprint** (Interactive taxonomic cluster breakdown and HNSW indexing diagram).
4. **Species Vector Explorer Table:**
   - Real-time search bar + filter dropdowns (Order, Danger Level).
   - Rows with thumbnails, names, badges, vector counts, and "Inspect Payload" button.
5. **Point Payload Drawer / Modal:**
   - Slide-out drawer or modal displaying raw JSON payload fields for selected vector points.

### B. Routing Integration in `AdminPage.jsx`
Add the new tab to `adminTabs`:
```javascript
{
  id: 'qdrant-vectors',
  label: 'Qdrant Vector DB',
  icon: <Database size={16} className="text-emerald-500" />
}
```
And render in main content:
```jsx
{activeTab === 'qdrant-vectors' && (
  <QdrantVectorDatabaseAdmin token={token} />
)}
```

---

## 5. Step-by-Step Implementation Checklist

When you are ready to build this feature, follow these exact steps:

- [ ] **Step 1:** Add `GET /api/admin/qdrant/species/{slug}/sample` and `GET /api/admin/qdrant/clusters` in [`backend_app/api/admin/router.py`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/backend_app/api/admin/router.py).
- [ ] **Step 2:** Create [`frontend_app/src/components/admin/QdrantVectorDatabaseAdmin.jsx`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/frontend_app/src/components/admin/QdrantVectorDatabaseAdmin.jsx) with telemetry cards, horizontal distribution meters, taxonomic breakdown, and searchable catalog table.
- [ ] **Step 3:** Mount the new tab `'qdrant-vectors'` in [`frontend_app/src/pages/AdminPage.jsx`](file:///c:/Users/songh/OneDrive/Desktop/Fyp/InsectID/frontend_app/src/pages/AdminPage.jsx).
- [ ] **Step 4:** Build the frontend with `npm run build` to verify zero errors.
- [ ] **Step 5:** Verify live rendering at `http://127.0.0.1:5173/admin` under the new **Qdrant Vector DB** tab.

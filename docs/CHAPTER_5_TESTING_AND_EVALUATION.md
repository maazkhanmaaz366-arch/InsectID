# Chapter 5: Testing and Evaluation

This chapter presents the testing carried out to ensure that the InsectID system works as intended and meets all functional, security, and non-functional requirements. Both manual verification and automated testing were conducted across the React/Vite frontend, the FastAPI backend (15 API modules), the MongoDB and Qdrant persistence layers, the YOLO11 + BioCLIP-2 computer-vision pipeline, and the Supervisor-orchestrated Multi-Agent Copilot.

---

## 5.1 Manual Testing

### 5.1.1 System Testing

Once the InsectID platform was integrated, system-level testing was performed end-to-end to uncover defects that might affect end users. The system testing process covered four complementary levels: **unit testing** of isolated core functions, **functional testing** of user-facing and API workflows across user roles (`Unregistered`, `RegisteredUser`, and `Admin`), **business rules testing** using the decision-table technique, and **integration testing** across coupled backend and AI modules.

---

### 5.1.2 Unit Testing

Unit testing checks the smallest testable units of the software (functions, methods, and classes) in isolation to verify that each behaves accurately on valid, boundary, and invalid inputs.

#### Unit Testing 1: Password Hashing and JWT Token Generation (`core/security.py`)

**Testing Objective:** To ensure `get_password_hash()`, `verify_password()`, and `create_access_token()` securely hash passwords with bcrypt and generate valid HS256 JWT tokens, as shown in **Table 5.1**.

**Table 5.1:** Unit test cases of `core/security.py` authentication helpers

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Hash password with `get_password_hash()` and verify with `verify_password()` | `raw = "SecureInsect#2026"` | Hash differs from plaintext; `verify_password()` returns `True` | Hash differs from plaintext; returned `True` | Pass |
| 2. | Call `verify_password()` with an incorrect password | `plain = "WrongPassword"`, valid hash | Returns `False` | Returned `False` | Pass |
| 3. | Generate and decode JWT using `create_access_token()` | `data = {"sub": "tester@insectid.com"}`, `expires_delta = 5 min` | Decoded payload contains `"sub": "tester@insectid.com"` and `"exp"` | Payload contained matching `"sub"` and `"exp"` | Pass |

#### Unit Testing 2: Upload Path Traversal Prevention & Image Format Validation (`core/uploads.py`)

**Testing Objective:** To ensure `get_upload_path()` blocks directory traversal attacks and `_image_extension()` accepts only valid JPEG, PNG, and WebP images, as shown in **Table 5.2**.

**Table 5.2:** Unit test cases of `core/uploads.py` file security validators

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Call `get_upload_path()` with a valid generated filename | `"scan_valid_123.jpg"` | Returns resolved `Path` inside `backend_app/uploads/` | Returned valid `Path` inside `uploads/` | Pass |
| 2. | Call `get_upload_path()` with traversal sequences or empty string | `"../.env"`, `"..\\main.py"`, `"subdir/file.jpg"`, `""` | Returns `None` for all unsafe inputs | Returned `None` for all unsafe inputs | Pass |
| 3. | Call `_image_extension()` with valid JPEG and PNG byte streams | 64x64 RGB JPEG bytes; 64x64 RGB PNG bytes | Returns `"jpg"` and `"png"` respectively | Returned `"jpg"` and `"png"` | Pass |
| 4. | Call `_image_extension()` with non-image text bytes | `b"not_an_image_payload"` | Raises `HTTPException(status_code=400)` | Raised `HTTPException(400)` | Pass |

#### Unit Testing 3: Threat Profiling, Blur Detection, and Sliding-Window Memory (`services.py`, `memory.py`)

**Testing Objective:** To verify species hazard classification (`get_threat_profile()`, `threat_to_coarse_group()`), image blur detection (`is_blurry()`), and multi-agent token compression (`SlidingWindowMemory.apply_window()`), as shown in **Table 5.3**.

**Table 5.3:** Unit test cases of threat profiling, blur detection, and sliding-window memory

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Call `get_threat_profile()` and `threat_to_coarse_group()` for critical/vector/unknown species | `"Latrodectus_mactans"`, `"Aedes_aegypti"`, `"NonExistent_Species_XYZ"` | Returns `CRITICAL`/`High_Risk`, `VECTOR`/`Disease_Vector`, and `UNKNOWN` | Returned expected threat levels and coarse groups | Pass |
| 2. | Call `is_blurry()` on uniform flat image vs. high-frequency checkerboard image | Flat `128x128` array (`128`); `128x128` checkerboard | Returns `True` for flat image and `False` for sharp image | Returned `True` for flat and `False` for sharp | Pass |
| 3. | Call `SlidingWindowMemory.apply_window()` with 10 messages and `window_size=6` | 10 `ChatMessage` turns | Compresses into 1 system summary + 6 recent messages (7 total) | Returned 7 messages with `"Earlier Conversation Summary"` at index 0 | Pass |

---

### 5.1.3 Functional Testing

Functional testing evaluates each feature from the user's and API consumer's perspective against system requirements without inspecting internal code paths.

#### Functional Testing 1: Role-Based Authentication & Access Control

**Testing Objective:** To ensure unverified users, invalid credentials, `RegisteredUser`, and `Admin` roles receive appropriate HTTP responses and dashboard/API access, as shown in **Table 5.4**.

**Table 5.4:** Functional test cases of authentication and role-based access control

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Login via `POST /api/users/login` as an unverified user | `is_verified = False`, valid password | `403 Forbidden` prompting email verification | Returned `403 Forbidden` | Pass |
| 2. | Login via `POST /api/users/login` with an incorrect password | Valid email, `"WrongPassword!"` | `401 Unauthorized` | Returned `401 Unauthorized` | Pass |
| 3. | Access `POST /api/multi-agent/chat` without an auth token | No `Authorization` header | `401 Unauthorized` (non-registered users blocked from chat) | Returned `401 Unauthorized` | Pass |
| 4. | Access `GET /api/admin/stats` as a `RegisteredUser` | Valid `RegisteredUser` Bearer token | `403 Forbidden` (admin privileges required) | Returned `403 Forbidden` | Pass |
| 5. | Access `GET /api/admin/stats` as an `Admin` | Valid `Admin` Bearer token | `200 OK` with `total_insects` and platform metrics | Returned `200 OK` with catalog stats | Pass |

#### Functional Testing 2: Public Catalog, Search, Geospatial Detection, and Vision Identification

**Testing Objective:** To verify core insect discovery, search autocomplete, GPS region lookup, and vision classification endpoints, as shown in **Table 5.5**. Note that Test Case 3 initially failed due to an assertion mismatch against the API response schema (`region_name` vs. `name`), which was documented, corrected in the test script, and re-verified.

**Table 5.5:** Functional test cases of catalog, search, location, and identification endpoints

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Query `GET /api/insects/?limit=5` and `GET /api/search/autocomplete?q=ant` | `limit=5`, `q="ant"` | `200 OK` returning JSON array of species and autocomplete hits | Returned `200 OK` with species list | Pass |
| 2. | Call `POST /api/location/detect` with Abbottabad GPS coordinates (Initial Run) | `latitude=34.1688`, `longitude=73.2215` | `200 OK` containing region identifier | Returned `200 OK` with `"name": "Abbottabad"` (`AssertionError`: test checked `"region_name"` instead of `"name"`) | Fail |
| 3. | Re-test `POST /api/location/detect` after aligning assertion with `RegionResult.name` | `latitude=34.1688`, `longitude=73.2215` | `200 OK` containing `"name": "Abbottabad"` and `nearest_hospitals` | Returned `200 OK` with `"name": "Abbottabad"` | Pass |
| 4. | Upload corrupt text file to `POST /api/insects/identify` | `"bad.txt"`, `b"corrupt_non_image"` | `400 Bad Request` rejecting non-image payload | Returned `400 Bad Request` | Pass |
| 5. | Upload valid sample image (`black_widow.jpg`) to `POST /api/insects/identify` | `black_widow.jpg` (`image/jpeg`) | `200 OK`, `success: true`, `data.primary_match` populated | Returned `200 OK` with `primary_match` and confidence score | Pass |
| 6. | Query `GET /api/users/me` and `PUT /api/users/me` | Authenticated user JWT, `full_name="QA Updated User"` | `200 OK` returning and updating user profile | Returned `200 OK` with updated `full_name` | Pass |
| 7. | Validate invalid email in `UserCreate` schema | `email="not-an-email"` | Raises Pydantic `ValidationError` | Raised `ValidationError` | Pass |
| 8. | Query clinical reference modules (`GET /api/medicines/`, `/treatments/`, `/regions/`, `/toolkits/`) — Initial Run | `GET /api/medicines/` | `200 OK` returning list of medicines | `500 ResponseValidationError` (`MedicineOut` required `dosage_guidelines` and `regional_availability_notes` missing on seeded `Redback Spider Antivenom`) | Fail |
| 9. | Re-test `GET /api/medicines/`, `/treatments/`, `/regions/`, `/toolkits/` after making optional fields nullable in `MedicineOut` | `GET /api/medicines/`, `/treatments/`, `/regions/`, `/toolkits/` | `200 OK` returning JSON lists for all 4 modules | Returned `200 OK` JSON lists for all 4 modules | Pass |
| 10. | Query Admin Qdrant, User Management, and Ingestion endpoints | `GET /api/admin/users`, `/qdrant/stats`, `/species/ingest` with Admin JWT | `200 OK` for all three admin endpoints | Returned `200 OK` for all three | Pass |
| 11. | Query Multi-Agent metadata and SSE streaming (`GET /architecture`, `/tools`, `POST /stream`) | Authenticated user JWT, `content="hello"` | `200 OK` with `specialized_nodes` and SSE `supervisor_routing`/`done` events | Returned `200 OK` with `specialized_nodes` and SSE stream events | Pass |

#### Functional Testing 3: Live Browser UI Verification Across User Roles (`http://localhost:5173/`)

**Testing Objective:** To manually verify the live React web interface in Google Chrome across **Unauthenticated Visitor**, **`RegisteredUser`**, and **`Admin`** roles—including navigation visibility, specimen identification UI, floating Multi-Agent widget, `/copilot` workspace, and `/admin` dashboard—as shown in **Table 5.6**.

**Table 5.6:** Live browser UI manual test cases across user roles

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Load Home page and open Multi-Agent Assistant as Unauthenticated Visitor | `http://localhost:5173/` (no login) | Home page renders completely; Assistant widget displays `"Registered Access Only"` gate | Home page rendered cleanly; Assistant displayed `"Registered Access Only"` with `"Sign In or Register"` button | Pass |
| 2. | Run live identification on `/identify` using Southern Black Widow sample | Sample card: `southern_black_widow.jpg` | Species name, match confidence, and threat level rendered on screen | Detected `Southern Black Widow` (`Latrodectus mactans`), `97% Match`, `HIGH RISK` | Pass |
| 3. | Sign in as `RegisteredUser` and inspect sidebar navigation | `qa_manual_user@example.com` (`RegisteredUser`) | User logged in; `Admin Panel` navigation link is hidden | Logged in (`MQ` avatar); sidebar showed user routes only (`Admin Panel` hidden) | Pass |
| 4. | Open floating Assistant widget, send query, and click Maximize button | Query: `"I was stung by a bee and have swelling"` | Personalized greeting, emergency triage response, and dialog expands on Maximize | Replied `"Hello Manual QA User!"` with `CRITICAL DANGER` banner; Maximize expanded dialog cleanly | Pass |
| 5. | Navigate directly to `/admin` as `RegisteredUser` | URL: `http://localhost:5173/admin` | Access blocked with forbidden message | Displayed `HTTP 403 FORBIDDEN — Administrator Access Restricted` with `Return Home` and `Switch Account` | Pass |
| 6. | Sign in as `Admin`, open `/admin`, and query `"show system health"` on `/copilot` | `qa_manual_admin@example.com` (`Admin`) | `/admin` dashboard loads with live metrics & tabs; `/copilot` returns live Telemetry table | `/admin` loaded 9 tabs & live metrics (`66` scans, `96` species); `/copilot` returned `InsectID Platform Health & Telemetry Report` | Pass |

---

### 5.1.4 Business Rules Testing

Business rules were tested using the **decision table technique**. Each table lists the conditions, actions, individual rules (columns), and merged rules (marked with `-` where a condition does not affect the outcome), followed by test cases covering every remaining rule.

#### Business Rule Set 1: Endpoint Authorization & Multi-Agent Access Gate

**Table 5.7:** Decision table for RBAC and Multi-Agent access control

| Conditions / Actions | Rule 1 | Rule 2 | Rule 3 | Rule 4 | Rule 5 | Rule 6 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **C1:** Target Endpoint Type (`Public`, `User/Chat`, `Admin`) | `Public` | `User/Chat` | `User/Chat` | `User/Chat` | `Admin` | `Admin` |
| **C2:** Authenticated & Verified (`Yes`, `No`) | `-` | `No` | `Yes` | `Yes` | `Yes` | `Yes` |
| **C3:** Account Active (`Yes`, `No`) | `-` | `-` | `No` | `Yes` | `Yes` | `Yes` |
| **C4:** Role is `Admin` (`Yes`, `No`) | `-` | `-` | `-` | `-` | `No` | `Yes` |
| **A1:** Allow Access (`200 OK`) | X | | | X | | X |
| **A2:** Reject Unauthenticated (`401`) | | X | | | | |
| **A3:** Reject Suspended / Forbidden (`403`) | | | X | | X | |

#### Business Rule Set 2: Supervisor Multi-Agent Routing & Human-in-the-Loop (HITL)

**Table 5.8:** Decision table for Supervisor routing and privilege enforcement (`SupervisorAgent.decide_routing`)

| Conditions / Actions | Rule 1 | Rule 2 | Rule 3 | Rule 4 | Rule 5 | Rule 6 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **C1:** Query contains Emergency / Symptom keyword (`Yes`, `No`) | `Yes` | `No` | `No` | `No` | `No` | `No` |
| **C2:** Query is Conversational Greeting (`Yes`, `No`) | `No` | `Yes` | `No` | `No` | `No` | `No` |
| **C3:** Admin Intent or `preferred_agent="admin"` (`Yes`, `No`) | `No` | `No` | `Yes` | `Yes` | `No` | `No` |
| **C4:** User Role is `Admin` (`Yes`, `No`) | `-` | `-` | `Yes` | `No` | `-` | `-` |
| **C5:** Research / Taxonomy / BioCLIP keyword (`Yes`, `No`) | `No` | `No` | `No` | `No` | `Yes` | `No` |
| **A1:** Route to `EmergencySpecialistAgent` (`priority="emergency"`) | X | | | | | |
| **A2:** Route to `BiologyExplorerAgent` (`priority="normal"`) | | X | | X | | X |
| **A3:** Route to `AdminCatalogSpecialistAgent` | | | X | | | |
| **A4:** Route to `ResearchSpecialistAgent` | | | | | X | |

**Table 5.9:** Business rule test cases derived from Decision Tables 5.7 and 5.8

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Rule 2 (Table 5.8): Greeting routed to Biology | `user_role="registereduser"`, `content="hello"` | Routed to `biology_explorer` with `"normal"` priority | Routed to `biology_explorer` | Pass |
| 2. | Rule 1 (Table 5.8): Emergency symptom overrides default | `content="I was bitten and have swelling and trouble breathing"` | Routed to `emergency_specialist` with `"emergency"` priority | Routed to `emergency_specialist` | Pass |
| 3. | Rule 3 (Table 5.8): Authorized admin telemetry request | `user_role="admin"`, `content="show system health"` | Routed to `admin_catalog_specialist` | Routed to `admin_catalog_specialist` | Pass |
| 4. | Rule 4 (Table 5.8): Non-admin blocked from Admin Specialist | `user_role="registereduser"`, `preferred_agent="admin"` | Blocked from `admin_catalog_specialist`; falls back to `biology_explorer` | Fell back to `biology_explorer` | Pass |
| 5. | Rule 5 (Table 5.8): Research taxonomy query routing | `content="Explain the phylogeny and bioclip vector cosine similarity"` | Routed to `research_specialist` | Routed to `research_specialist` | Pass |

---

### 5.1.5 Integration Testing

Integration testing verifies that independently developed modules exchange data correctly across interfaces and persistence stores.

#### Integration Testing 1: Multi-Agent Chat Persistence, Tenant Isolation & HITL Action Resolution

**Testing Objective:** To verify end-to-end interaction across **Users (JWT Auth) $\rightarrow$ Multi-Agent Router $\rightarrow$ Supervisor $\rightarrow$ Specialist Agents $\rightarrow$ Tools $\rightarrow$ MongoDB `agent_threads`**, including strict multi-tenant thread isolation and HITL approval/rejection, as shown in **Table 5.10**.

**Table 5.10:** Integration test cases for Multi-Agent orchestration, persistence, and isolation

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | Emergency chat persistence (`Router -> Supervisor -> EmergencyAgent -> ThreadManager`) | `content="I was stung by a bee and have swelling"`, `preferred_agent="auto"` | `200 OK`; routed to `emergency_specialist`; tools executed; thread saved in MongoDB | Returned `200 OK`, `routed_agent="emergency_specialist"`, tools logged | Pass |
| 2. | Cross-tenant thread isolation (`Admin` requests `User`'s `thread_id`) | `GET /api/multi-agent/threads/{user_thread_id}` with Admin JWT | `404 Not Found` (strict isolation by `user_id`) | Returned `404 Not Found` | Pass |
| 3. | Owner thread retrieval (`User` requests own `thread_id`) | `GET /api/multi-agent/threads/{user_thread_id}` with Owner JWT | `200 OK` returning $\ge 2$ persisted messages | Returned `200 OK` with persisted turn history | Pass |
| 4. | Admin telemetry & HITL maintenance workflow (`AdminAgent -> admin_get_system_health -> HITL -> Action Resolve`) | `"show system health"` followed by `"clear cache"` and `decision="rejected"` | Telemetry returned; `pending_action` created; rejection resolved with `200 OK` | Telemetry returned, HITL card created and rejected cleanly | Pass |

#### Integration Testing 2: Specimen Image Upload, Identification History, PDF Reports, and Feedback/Notifications

**Testing Objective:** To verify end-to-end data flow across **(a)** `/api/multi-agent/upload-image` (Upload $\rightarrow$ YOLO11 + BioCLIP-2 + Qdrant $\rightarrow$ Catalog Hydration $\rightarrow$ Agent Graph), **(b)** `/api/identification-history/sync` $\rightarrow$ `/api/reports/identification` (PDF Report Generation), and **(c)** `/api/feedback/` $\rightarrow$ `/api/notifications/` $\rightarrow$ `/api/feedback/admin/`, as shown in **Table 5.11**.

**Table 5.11:** Integration test cases for Image Upload, History-to-PDF Report, and Feedback-to-Notification workflows

| No. | Test case / Test script | Attribute and value | Expected result | Actual result | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1. | `POST /api/multi-agent/upload-image` with `black_widow.jpg` | Authenticated user JWT, `black_widow.jpg`, `preferred_agent="auto"` | `200 OK` with `thread_id`, identified `detection.insect_name != "Unidentified Specimen"`, `confidence > 0`, and specialist reply | Returned `200 OK` with identified species, confidence $> 0$, and persisted thread | Pass |
| 2. | `POST /api/identification-history/sync` $\rightarrow$ `GET /api/identification-history/` $\rightarrow$ `POST /api/reports/identification` | Synced scan (`Latrodectus mactans`, `95.2%`), then `history_id` sent to PDF report endpoint | `201 Created`, history listed, and PDF report returned starting with `%PDF-` bytes | Returned `201`, listed history, and returned valid `%PDF-` binary | Pass |
| 3. | `POST /api/feedback/` $\rightarrow$ `GET /api/notifications/` $\rightarrow$ `PUT /api/notifications/read-all` $\rightarrow$ `DELETE /api/feedback/admin/{id}` | User feedback (`predicted="Wasp"`, `correction="Hornet"`) | Feedback queued (`201`), automatic notification generated for user, marked read (`200`), and cleaned up by Admin | Feedback created, notification verified & marked read, admin cleanup succeeded | Pass |

---

## 5.2 Automated Testing

### 5.2.1 Tools Used

**Table 5.12** summarizes the automated testing and verification tools applied across the backend, ML retrieval layer, and frontend application.

**Table 5.12:** Automated testing and verification tools used

| Tool Name | Tool Description | Applied on | Result |
| :--- | :--- | :--- | :--- |
| **Python `unittest` + FastAPI `TestClient`** | Automated unit, business-rule, functional, and integration test runner (`backend_app/tests/test_comprehensive_system.py`) | All 15 backend modules (`users`, `insects`, `search`, `location`, `medicines`, `treatments`, `regions`, `toolkits`, `identification_history`, `reports`, `feedback`, `notifications`, `admin`, `ml_model`, `multi_agent`) and `core/` utilities (26 test cases) | **26 / 26 Passed** in 17.011s |
| **Qdrant & MongoDB E2E Verifier** | Custom integration audit script (`backend_app/verify_e2e_integration.py`) | Qdrant `insects_bioclip2` collection (39,576 vectors, 768-dim) and MongoDB catalog enrichment | **Pass** |
| **Vite 8 Production Bundler (`npm run build`)** | Automated client-side module transformation, dependency resolution, and production bundle verification | All React components and pages in `frontend_app/` (2,278 modules) | **Pass** (built in 5.19s, 0 build errors) |
| **ESLint 10 (`npm run lint`)** | Automated static code quality and React Hooks linter | All `.js`/`.jsx` source files in `frontend_app/src/` | **Fail** (227 lint findings: 216 errors, 11 warnings, primarily unused icon imports and React 19 `set-state-in-effect` rules; flagged for cleanup) |

### 5.2.2 Automated Execution Observations

1. **Defects Discovered & Fixed During Testing:**
   - **Schema Defect in `GET /api/medicines/` (`MedicineOut`):** Seeded antivenom records (e.g., *Redback Spider Antivenom*) lacked `dosage_guidelines` and `regional_availability_notes`, causing `ResponseValidationError` (`500`). Fixed `MedicineOut` in `backend_app/api/medicines/schemas.py` by making those fields optional and adding seeded clinical fields (`dosage_form`, `strength`, `indications`, `contraindications`, `side_effects`, `storage`), after which `GET /api/medicines/` passed (`200 OK`).
   - **Email Verification & QA Fixture Alignment:** `/api/users/register` rolls back with `503` when offline SMTP cannot deliver verification emails, `/api/users/login` enforces `is_verified=True` (`403` otherwise), and Pydantic `EmailStr` rejects `.test` reserved domains. Updating QA fixtures to `@example.com` with verified test accounts resolved all auth fixture failures.
   - **Location Schema Assertion:** `test_04_location_geospatial_detect` initially asserted `"region_name"` instead of `RegionResult.name`; aligning with `"name"` passed (`200 OK`).
   - After these fixes, all **26 / 26** backend tests passed in **17.011s**.
2. **Offline LLM Graceful Fallback:** When outbound requests to OpenRouter were blocked by sandbox network policy (`403`), `llm_engine.py` automatically fell back to `_fallback_heuristic_response()` without crashing, ensuring uninterrupted clinical, entomological, and administrative responses.
3. **Frontend Static Analysis:** While `vite build` succeeded cleanly across all 2,278 modules, `eslint .` reported 227 static-analysis findings (unused imports and `react-hooks/set-state-in-effect` warnings). Recording this honestly identifies technical debt for the next code-cleanup pass without blocking production bundling.

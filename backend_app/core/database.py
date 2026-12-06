from motor.motor_asyncio import AsyncIOMotorClient
from core.config import settings
from urllib.parse import urlsplit, urlunsplit

class Database:
    client: AsyncIOMotorClient = None

db = Database()

async def connect_to_mongo():
    # Keep connection strings such as mongodb://localhost:27017/ usable while
    # still selecting the application's expected database when no path is set.
    parsed_url = urlsplit(settings.DATABASE_URL)
    database_url = settings.DATABASE_URL
    if parsed_url.scheme in {"mongodb", "mongodb+srv"} and parsed_url.path in {"", "/"}:
        database_url = urlunsplit(parsed_url._replace(path="/insectid"))

    db.client = AsyncIOMotorClient(
        database_url,
        maxPoolSize=100,
        # Let Motor open connections on demand. A non-zero minimum is applied
        # to each replica-set member and can create needless connection churn
        # for Atlas deployments, especially during startup/reconnects.
        minPoolSize=0,
        maxIdleTimeMS=45000,
        serverSelectionTimeoutMS=30000,
        connectTimeoutMS=10000,
        socketTimeoutMS=45000,
        retryWrites=True,
    )
    # AsyncIOMotorClient connects lazily; the first database operation verifies
    # the server. Do not report a successful connection before that happens.
    print("MongoDB client initialized (maxPool=100, minPool=0); awaiting first database operation")

async def close_mongo_connection():
    if db.client:
        db.client.close()
        print("Closed MongoDB connection")

async def init_indexes():
    db_instance = db.client.get_database()
    
    # 1. Users
    try:
        # Keep legacy account records compatible with the current role model.
        await db_instance.get_collection("users").update_many(
            {"role": {"$regex": "^(doctor|guest)$", "$options": "i"}},
            [{"$set": {"role": {"$cond": [
                {"$regexMatch": {"input": {"$toLower": "$role"}, "regex": "^guest$"}},
                "Unregistered",
                "RegisteredUser"
            ]}}}]
        )
        await db_instance.get_collection("users").create_index("email", unique=True)
        await db_instance.get_collection("users").create_index("username", unique=True)
        await db_instance.get_collection("users").create_index([("role", 1), ("is_active", 1)])
        await db_instance.get_collection("users").create_index([("location", "2dsphere")])
        await db_instance.get_collection("users").create_index([("created_at", -1)])
    except Exception as e:
        print(f"Index notice (users): {e}")
    
    # 2. Regions (Geospatial + Bounding Box + Text)
    try:
        await db_instance.get_collection("regions").create_index("name", unique=True)
        await db_instance.get_collection("regions").create_index("province")
        await db_instance.get_collection("regions").create_index([("location", "2dsphere")])
        await db_instance.get_collection("regions").create_index([("bounding_box", "2dsphere")])
        await db_instance.get_collection("regions").create_index([("name", "text"), ("province", "text")])
    except Exception as e:
        print(f"Index notice (regions): {e}")
        
    for coll in ["medicines", "toolkits"]:
        try:
            await db_instance.get_collection(coll).create_index("name", unique=True)
        except Exception:
            pass
            
    try:
        await db_instance.get_collection("treatments").create_index("title", unique=True)
    except Exception:
        pass
        
    # 3. Insects (Uniqueness, Weighted Text search, Danger triage, Taxonomy, Popularity)
    try:
        await db_instance.get_collection("insects").create_index("common_name", unique=True)
        await db_instance.get_collection("insects").create_index("scientific_name", unique=True)
        await db_instance.get_collection("insects").create_index("slug", unique=True)
        await db_instance.get_collection("insects").create_index([
            ("common_name", "text"),
            ("scientific_name", "text"),
            ("keywords", "text"),
            ("search_vector", "text")
        ], weights={"common_name": 10, "scientific_name": 8, "keywords": 5, "search_vector": 3}, name="insect_text_idx")
        await db_instance.get_collection("insects").create_index([("danger_level", 1), ("danger_severity_score", -1)])
        await db_instance.get_collection("insects").create_index([("common_in_regions.region_id", 1)])
        await db_instance.get_collection("insects").create_index([("taxonomy.order", 1), ("taxonomy.family", 1)])
        await db_instance.get_collection("insects").create_index([("scan_count", -1)])
        await db_instance.get_collection("insects").create_index([("last_detected_at", -1)])
    except Exception as e:
        print(f"Index notice (insects): {e}")
    
    # 4. History (Summary) & Details (Deep Payload)
    try:
        await db_instance.get_collection("identification_history").create_index([("user_id", 1), ("created_at", -1)])
        await db_instance.get_collection("identification_history").create_index([("user_email", 1), ("created_at", -1)])
        await db_instance.get_collection("identification_history").create_index([("primary_detection.insect_id", 1)])
        await db_instance.get_collection("identification_history").create_index([("primary_detection.danger_level", 1)])
        await db_instance.get_collection("identification_history").create_index([("detected_region_id", 1)])
        await db_instance.get_collection("identification_history").create_index([("user_location", "2dsphere")])
        await db_instance.get_collection("identification_history").create_index(
            [("created_at", 1)],
            expireAfterSeconds=7776000  # 90-day retention for guest/history records
        )
    except Exception as e:
        print(f"Index notice (history): {e}")

    try:
        await db_instance.get_collection("identification_details").create_index([("history_id", 1)], unique=True)
        await db_instance.get_collection("identification_details").create_index(
            [("created_at", 1)],
            expireAfterSeconds=7776000  # Keep detail payloads aligned with history retention.
        )
    except Exception as e:
        print(f"Index notice (details): {e}")

    # 5. Notifications & TTL
    try:
        await db_instance.get_collection("notifications").create_index([("user_email", 1), ("created_at", -1)])
        await db_instance.get_collection("notifications").create_index([("user_id", 1), ("is_read", 1), ("created_at", -1)])
        await db_instance.get_collection("notifications").create_index([("expires_at", 1)], expireAfterSeconds=0)
    except Exception as e:
        print(f"Index notice (notifications): {e}")
    
    # 6. Feedback & Admin Workflow
    try:
        await db_instance.get_collection("feedback").create_index([("status", 1), ("created_at", -1)])
        await db_instance.get_collection("feedback").create_index([("is_identification_feedback", 1), ("is_corrected", 1)])
        await db_instance.get_collection("feedback").create_index([("user_id", 1), ("created_at", -1)])
        await db_instance.get_collection("feedback").create_index([("history_id", 1)])
    except Exception as e:
        print(f"Index notice (feedback): {e}")
        
    print("Database indexes initialized and verified")

async def init_schema_validation():
    """
    Applies JSON Schema validation rules across core MongoDB collections.
    """
    db_instance = db.client.get_database()
    
    # Insects Schema Validation
    insect_schema = {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["common_name", "scientific_name", "danger_level"],
            "properties": {
                "common_name": {"bsonType": "string", "minLength": 2, "maxLength": 120},
                "scientific_name": {"bsonType": "string"},
                "danger_level": {
                    "enum": [
                        "High Risk", "Medium Risk", "Low Risk",
                        "Property Damage", "Disease Vector", "Safe",
                        "Red", "Yellow", "Green", "White"
                    ]
                },
                "size_cm": {"bsonType": ["double", "int", "null"], "minimum": 0, "maximum": 100},
                "common_in_regions": {"bsonType": "array"},
                "associated_medicines": {"bsonType": "array"}
            }
        }
    }
    
    try:
        await db_instance.command({
            "collMod": "insects",
            "validator": insect_schema,
            "validationLevel": "moderate"
        })
        print("Schema validation configured for 'insects'")
    except Exception as e:
        print(f"Schema validation notice (insects): {e}")

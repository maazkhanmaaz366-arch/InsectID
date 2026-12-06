import time
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from qdrant_client import QdrantClient
from qdrant_client.models import Filter, FieldCondition, MatchValue
from api.insects.species_catalog_data import SPECIES_DEFINITIONS

def run_update():
    db_path = "backend_app/api/ml_model/qdrant_db"
    print(f"Connecting to Qdrant at {db_path}...")
    client = QdrantClient(path=db_path)
    collection = "insects_bioclip2"
    
    start_time = time.time()
    updated_count = 0
    total_species = len(SPECIES_DEFINITIONS)
    
    print(f"Beginning payload update for {total_species} species...")
    for i, (species_slug, data) in enumerate(SPECIES_DEFINITIONS.items()):
        tax = data.get("taxonomy", {})
        payload = {
            "common_name": data["common_name"],
            "danger_profile": data["danger_profile"],
            "functional_group": data.get("functional_group", tax.get("order", "Arthropoda")),
            "scientific_name": data["scientific_name"],
            "kingdom": tax.get("kingdom", "Animalia"),
            "phylum": tax.get("phylum", "Arthropoda"),
            "class": tax.get("class", ""),
            "order": tax.get("order", ""),
            "family": tax.get("family", ""),
            "genus": tax.get("genus", ""),
            "bioclip_prompt": f"a photo of {data['scientific_name']}, {data['common_name']}"
        }
        
        # Apply payload update to all points matching this species
        species_filter = Filter(must=[FieldCondition(key="species", match=MatchValue(value=species_slug))])
        client.set_payload(collection_name=collection, payload=payload, points=species_filter)
        updated_count += 1
        if updated_count % 10 == 0 or updated_count == total_species:
            print(f"[{updated_count}/{total_species}] Updated payload for {species_slug} -> '{data['common_name']}'")
            
    # Also update atrax-robustus and atta-texana hyphenated variants
    client.set_payload(
        collection_name=collection,
        payload={
            "common_name": "Sydney Funnel-Web Spider",
            "danger_profile": "Widely considered the most dangerous spider to humans. Venom contains delta-atracotoxin, a potent neurotoxin; untreated bites can be fatal in under 15 minutes.",
            "functional_group": "Funnel-Web Spider (Atracidae)",
            "class": "Arachnida", "order": "Araneae", "family": "Atracidae", "genus": "Atrax"
        },
        points=Filter(must=[FieldCondition(key="species", match=MatchValue(value="atrax-robustus"))])
    )
    print("Updated atrax-robustus.")

    client.set_payload(
        collection_name=collection,
        payload={
            "common_name": "Texas Leafcutter Ant",
            "danger_profile": "Fungus-farming leafcutter ant with powerful polymorphic caste mandibles; significant agricultural defoliation pest.",
            "functional_group": "Leafcutter Ant (Formicidae)",
            "class": "Insecta", "order": "Hymenoptera", "family": "Formicidae", "genus": "Atta"
        },
        points=Filter(must=[FieldCondition(key="species", match=MatchValue(value="atta-texana"))])
    )
    print("Updated atta-texana.")
    
    elapsed = time.time() - start_time
    print(f"\n[+] Finished updating Qdrant payloads in {elapsed:.2f} seconds.")
    
    # Quick verification
    print("\nVerifying Qdrant point payloads...")
    empty_common = 0
    empty_danger = 0
    total_verified = 0
    offset = None
    while True:
        points, offset = client.scroll(collection, limit=2000, offset=offset, with_payload=['species', 'common_name', 'danger_profile'], with_vectors=False)
        for p in points:
            total_verified += 1
            if not p.payload.get('common_name'):
                empty_common += 1
            if not p.payload.get('danger_profile'):
                empty_danger += 1
        if offset is None:
            break
            
    print(f"Total points: {total_verified}")
    print(f"Points with empty common_name: {empty_common}")
    print(f"Points with empty danger_profile: {empty_danger}")

if __name__ == "__main__":
    run_update()

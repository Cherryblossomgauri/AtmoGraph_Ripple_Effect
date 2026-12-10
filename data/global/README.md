# Global source-backed data intake

Place normalized, source-backed CSV files in `data/raw/global/`, then run:

```powershell
python scripts/import_global_data.py --source-name OECD_ICIO_UN_COMTRADE_WPI
python scripts/load_global_neo4j.py
```

Required CSV contracts:
- `countries.csv`: `country_id,country_name,region`
- `industries.csv`: `industry_id,industry_name,country_id,industry_category`
- `transactions.csv`: `transaction_id,supplier_industry_id,buyer_industry_id,transaction_value_usd,dependency_strength,product_category,reference_year`
- `ports.csv`: `port_id,port_name,country_id,capacity_index`
- `shipping_routes.csv`: `route_id,source_port_id,destination_port_id,transit_days,route_capacity_index`
- `industry_port_links.csv`: `link_id,industry_id,port_id,usage_type,share`
- Optional `disruptions.csv`: `disruption_id,event_type,target_type,target_id,severity,start_date,duration_days`

The importer validates IDs and references and marks imported rows `is_synthetic=false`, retaining `source_name` and `source_record_id`. It does **not** manufacture shipping routes, industry-port links, disruption labels, severity, or duration. Those must come from source data or an auditable transformation. `data/synthetic/` and its existing model artifacts are left untouched.

OECD ICIO, UN Comtrade and World Port Index have different grains and identifiers. They must be joined through documented country/industry/product/port mappings; do not equate a port to an industry or invent port-to-industry edges from co-occurrence. Add source URLs, release/version, retrieval date and transformation notes to your submission's provenance record.

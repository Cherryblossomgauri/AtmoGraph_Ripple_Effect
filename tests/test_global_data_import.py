import subprocess
import sys
from pathlib import Path

import pandas as pd


PROJECT = Path(__file__).resolve().parents[1]


def test_global_data_import_validates_and_stages_source_rows(tmp_path):
    source = tmp_path / "source"
    output = tmp_path / "output"
    source.mkdir()
    fixtures = {
        "countries.csv": [{"country_id":"TWN","country_name":"Taiwan","region":"East Asia"}],
        "industries.csv": [{"industry_id":"TWN_SEMI","industry_name":"Semiconductors","country_id":"TWN","industry_category":"SEMI"}],
        "transactions.csv": [{"transaction_id":"TX1","supplier_industry_id":"TWN_SEMI","buyer_industry_id":"TWN_SEMI","transaction_value_usd":100,"dependency_strength":0.5,"product_category":"chips","reference_year":2025}],
        "ports.csv": [{"port_id":"TW_KHH","port_name":"Kaohsiung","country_id":"TWN","capacity_index":50}],
        "shipping_routes.csv": [{"route_id":"R1","source_port_id":"TW_KHH","destination_port_id":"TW_KHH","transit_days":1,"route_capacity_index":10}],
        "industry_port_links.csv": [{"link_id":"L1","industry_id":"TWN_SEMI","port_id":"TW_KHH","usage_type":"export","share":0.5}],
    }
    for filename, rows in fixtures.items():
        pd.DataFrame(rows).to_csv(source / filename, index=False)

    result = subprocess.run(
        [sys.executable, str(PROJECT / "scripts/import_global_data.py"),
         "--input", str(source), "--output", str(output), "--source-name", "TEST_SOURCE"],
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stderr
    staged = pd.read_csv(output / "ports.csv")
    assert staged.loc[0, "source_name"] == "TEST_SOURCE"
    assert not bool(staged.loc[0, "is_synthetic"])
    assert (output / "source_manifest.json").exists()

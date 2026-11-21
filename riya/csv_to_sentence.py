import pandas as pd

CSV_FILE = "shipments.csv"
OUTPUT_FILE = "supply_sentences.txt"

df = pd.read_csv(CSV_FILE, encoding="utf-8")
df = df.dropna(subset=["supplier", "destination", "quantity"])

count = 0
with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
    for _, row in df.iterrows():
        sentence = (
            f"{str(row['supplier']).strip()} ships "
            f"{int(row['quantity'])} units to "
            f"{str(row['destination']).strip()}."
        )
        f.write(sentence + "\n")
        count += 1

print(f"{count} sentences written to {OUTPUT_FILE}")
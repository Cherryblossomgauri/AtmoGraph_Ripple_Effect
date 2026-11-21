import spacy

nlp = spacy.load("en_core_web_sm")

# The names that appear in shipments.csv
COMPANIES = ["InnoForge", "All Things", "Foxconn", "Samsung"]
COUNTRIES = ["China", "India", "Japan", "Germany", "Australia", "United States", "France"]

# Teach spaCy these names before its own guesses are used
ruler = nlp.add_pipe("entity_ruler", before="ner")
patterns = [{"label": "ORG", "pattern": name} for name in COMPANIES]
patterns += [{"label": "GPE", "pattern": name} for name in COUNTRIES]
ruler.add_patterns(patterns)

with open("supply_sentences.txt", encoding="utf-8") as f:
    lines = [line.strip() for line in f if line.strip()]

found = {"ORG": set(), "GPE": set()}

for line in lines:
    doc = nlp(line)
    print(line)
    for ent in doc.ents:
        text = ent.text.removeprefix("the ")
        print(f"   {text:25} -> {ent.label_}")
        # Keep only the names we know from the CSV, so "iPhones" is ignored
        if text in COMPANIES and ent.label_ == "ORG":
            found["ORG"].add(text)
        elif text in COUNTRIES and ent.label_ == "GPE":
            found["GPE"].add(text)
    print()

print("Companies (ORG):", sorted(found["ORG"]))
print("Countries (GPE):", sorted(found["GPE"]))
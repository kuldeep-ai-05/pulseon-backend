import argparse
import ast
import csv
import html
import json
import re
from pathlib import Path


def safe_text(value):
    if value is None:
        return ""
    text = str(value).strip()
    if not text or text.lower() in {"null", "none", "nan"}:
        return ""
    return text


def parse_list(value):
    text = safe_text(value)
    if not text:
        return []
    try:
        parsed = ast.literal_eval(text)
        if isinstance(parsed, list):
            return [safe_text(item) for item in parsed if safe_text(item)]
    except Exception:
        pass
    return [item.strip() for item in re.split(r"[|;,]\s*", text) if item.strip()]


def slugify(value, fallback="document"):
    text = safe_text(value).lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text[:80] or fallback


def compact_sentence(parts):
    sentence = " ".join(safe_text(part) for part in parts if safe_text(part))
    return re.sub(r"\s+", " ", sentence).strip()


def narrative_paragraphs(record):
    name = safe_text(record.get("name")) or "Unnamed organization"
    org_type = safe_text(record.get("organization_type")) or "organization"
    facility_type = safe_text(record.get("facilityTypeId"))
    address_line1 = safe_text(record.get("address_line1"))
    city = safe_text(record.get("address_city"))
    region = safe_text(record.get("address_stateOrRegion"))
    country = safe_text(record.get("address_country")) or "Ghana"
    unique_id = safe_text(record.get("unique_id"))
    source_url = safe_text(record.get("source_url"))
    description = safe_text(record.get("description"))
    organization_description = safe_text(record.get("organizationDescription"))
    mission_statement = safe_text(record.get("missionStatement"))

    specialties = parse_list(record.get("specialties"))
    procedures = parse_list(record.get("procedure"))
    equipment = parse_list(record.get("equipment"))
    capabilities = parse_list(record.get("capability"))
    phone_numbers = parse_list(record.get("phone_numbers"))
    websites = parse_list(record.get("websites"))

    header = compact_sentence(
        [
            f"{name} is recorded as a {org_type}.",
            f"Facility type: {facility_type}." if facility_type else "",
            f"Pulseon facility identifier: {unique_id}." if unique_id else "",
        ]
    )

    location = compact_sentence(
        [
            "The listed location is",
            address_line1 + "," if address_line1 else "",
            city + "," if city else "",
            region + "," if region else "",
            country + ".",
        ]
    )

    source_line = compact_sentence(
        [
            f"The source page for this profile is {source_url}." if source_url else "",
            f"Primary website reference: {websites[0]}." if websites else "",
            f"Official website: {safe_text(record.get('officialWebsite'))}." if safe_text(record.get("officialWebsite")) else "",
        ]
    )

    summary = compact_sentence(
        [
            description,
            organization_description,
            mission_statement,
        ]
    )

    capability_section = []
    if specialties:
        capability_section.append("Specialties noted in the source include: " + ", ".join(specialties) + ".")
    if procedures:
        capability_section.append("Procedures mentioned in the source include: " + ", ".join(procedures) + ".")
    if equipment:
        capability_section.append("Equipment references include: " + ", ".join(equipment) + ".")
    if capabilities:
        capability_section.append("Capability statements captured from the source include: " + "; ".join(capabilities) + ".")

    operations = compact_sentence(
        [
            f"Contact phone numbers: {', '.join(phone_numbers)}." if phone_numbers else "",
            f"Contact email: {safe_text(record.get('email'))}." if safe_text(record.get("email")) else "",
            f"Accepts volunteers: {safe_text(record.get('acceptsVolunteers'))}." if safe_text(record.get("acceptsVolunteers")) else "",
            f"Year established: {safe_text(record.get('yearEstablished'))}." if safe_text(record.get("yearEstablished")) else "",
            f"Reported number of doctors: {safe_text(record.get('numberDoctors'))}." if safe_text(record.get("numberDoctors")) else "",
            f"Reported capacity: {safe_text(record.get('capacity'))}." if safe_text(record.get("capacity")) else "",
        ]
    )

    return [paragraph for paragraph in [header, location, source_line, summary, *capability_section, operations] if paragraph]


def render_txt(record):
    name = safe_text(record.get("name")) or "Unnamed organization"
    unique_id = safe_text(record.get("unique_id"))
    lines = [
        "Pulseon Synthetic Source Document",
        "This file is synthetic and was generated from the challenge CSV for Databricks IDP validation.",
        "",
        f"Organization name: {name}",
        f"Unique ID: {unique_id}" if unique_id else "",
        "",
    ]
    lines.extend(narrative_paragraphs(record))
    return "\n\n".join(line for line in lines if line)


def render_html(record):
    name = safe_text(record.get("name")) or "Unnamed organization"
    paragraphs = narrative_paragraphs(record)
    items = "\n".join(f"<p>{html.escape(paragraph)}</p>" for paragraph in paragraphs)
    return f"""<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>{html.escape(name)} - Synthetic Pulseon Source</title>
  </head>
  <body>
    <h1>{html.escape(name)}</h1>
    <p><strong>Note:</strong> This synthetic source document was generated from the challenge CSV for Databricks IDP validation.</p>
    {items}
  </body>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description="Generate synthetic raw documents from the provided challenge CSV.")
    parser.add_argument("--input-csv", required=True, help="Path to the source CSV.")
    parser.add_argument("--output-dir", required=True, help="Directory where synthetic documents will be written.")
    parser.add_argument("--limit", type=int, default=0, help="Optional maximum number of rows to convert. 0 means all rows.")
    args = parser.parse_args()

    input_csv = Path(args.input_csv)
    output_dir = Path(args.output_dir)
    txt_dir = output_dir / "txt"
    html_dir = output_dir / "html"
    output_dir.mkdir(parents=True, exist_ok=True)
    txt_dir.mkdir(parents=True, exist_ok=True)
    html_dir.mkdir(parents=True, exist_ok=True)

    manifest = []
    count = 0
    with input_csv.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            if args.limit and count >= args.limit:
                break
            count += 1
            unique_id = safe_text(row.get("unique_id")) or f"row-{count}"
            name = safe_text(row.get("name")) or f"record-{count}"
            base_name = f"{count:04d}-{slugify(name)}-{slugify(unique_id, fallback='uid')}"

            txt_path = txt_dir / f"{base_name}.txt"
            html_path = html_dir / f"{base_name}.html"

            txt_path.write_text(render_txt(row), encoding="utf-8")
            html_path.write_text(render_html(row), encoding="utf-8")

            manifest.append(
                {
                    "row_number": count,
                    "unique_id": unique_id,
                    "name": name,
                    "txt_file": str(txt_path.name),
                    "html_file": str(html_path.name),
                }
            )

    (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    (output_dir / "README.txt").write_text(
        "\n".join(
            [
                "These files are synthetic source documents generated from the provided challenge CSV.",
                "Use them only to validate the Databricks raw-document ingest, extraction, and verification path.",
                "Do not present them as original external evidence for challenge compliance.",
            ]
        ),
        encoding="utf-8",
    )

    print(
        json.dumps(
            {
                "input_csv": str(input_csv),
                "output_dir": str(output_dir),
                "document_count": count,
                "txt_dir": str(txt_dir),
                "html_dir": str(html_dir),
                "manifest": str(output_dir / "manifest.json"),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()

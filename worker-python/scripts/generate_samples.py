"""Generate realistic sample policy and vendor contract PDFs inside samples/."""

from pathlib import Path

from fpdf import FPDF

ROOT_DIR = Path(__file__).resolve().parents[2]
SAMPLES_DIR = ROOT_DIR / "samples"


def _build_pdf(title: str, sections: list[tuple[str, list[str]]], output_path: Path) -> None:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.set_font("Helvetica", "B", 16)
    pdf.cell(0, 10, title, ln=True)
    pdf.ln(4)

    for heading, paragraphs in sections:
        pdf.set_font("Helvetica", "B", 12)
        pdf.cell(0, 8, heading, ln=True)
        pdf.set_font("Helvetica", "", 10)
        for para in paragraphs:
            pdf.multi_cell(0, 5.5, para)
            pdf.ln(2)
        pdf.ln(2)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    pdf.output(str(output_path))


def generate_policy_pdf() -> Path:
    sections = [
        (
            "1. Data Privacy & Security",
            [
                "1.1 Encryption Standards: All vendor systems storing, transmitting, or processing Customer PII must encrypt data at rest using AES-256 or stronger and encrypt all data in transit using TLS 1.3.",
                "1.2 Security Attestation: Vendor must maintain an active SOC 2 Type II certification and provide an updated audit report annually upon request.",
                "1.3 Breach Notification: Vendor must notify Customer of any confirmed or suspected security incident involving Customer data within 24 hours of discovery.",
            ],
        ),
        (
            "2. Service Level Agreement (SLA)",
            [
                "2.1 Availability Guarantee: Production services must maintain at least 99.9% monthly uptime excluding scheduled maintenance windows.",
                "2.2 Incident Response: Critical Priority 1 (P1) production outages must receive an initial engineering response within 1 hour.",
                "2.3 Service Credits: If monthly availability falls below 99.9%, Customer is entitled to a 10% monthly fee credit for each 0.5% below the SLA threshold.",
            ],
        ),
        (
            "3. Liability & Indemnification",
            [
                "3.1 Indemnification: The agreement must provide mutual indemnification for third-party intellectual property (IP) infringement claims.",
                "3.2 Liability Cap: Vendor aggregate liability must be capped at no less than 12 months of fees paid or payable under the agreement.",
                "3.3 Governing Law: The agreement shall be governed by and construed in accordance with the laws of the State of Delaware.",
            ],
        ),
    ]
    out_path = SAMPLES_DIR / "acme-security-sla-policy.pdf"
    _build_pdf("Acme Corp Enterprise Compliance & Security Playbook", sections, out_path)
    return out_path


def generate_contract_pdf() -> Path:
    sections = [
        (
            "1. Data Security & Incident Response",
            [
                "1.1 Encryption & Certification (Compliant): Provider encrypts all Customer Personal Data at rest using AES-256 and in transit using TLS 1.3, and maintains an active SOC 2 Type II certification.",
                "1.2 Breach Notice (Violation): In the event of a confirmed data breach, Provider will notify Customer within 72 hours after completing internal root-cause investigation.",
            ],
        ),
        (
            "2. Service Levels & Support",
            [
                "2.1 Uptime & Credits (Violation): Provider targets 99.0% monthly uptime on a commercially reasonable basis. Customer acknowledges that no service credits or fee refunds apply for downtime.",
                "2.2 Support Response (Compliant): Provider will acknowledge Priority 1 outages within 1 hour via its 24/7 incident portal.",
            ],
        ),
        (
            "3. Liability, Indemnification & Governing Law",
            [
                "3.1 Limitation of Liability (Violation): Provider's maximum aggregate liability arising out of this Agreement shall not exceed 1 month of fees paid prior to the claim, and Provider disclaims all IP indemnification obligations.",
                "3.2 Governing Law (Compliant): This Agreement is governed by the laws of the State of Delaware.",
            ],
        ),
    ]
    out_path = SAMPLES_DIR / "vendor-cloud-contract.pdf"
    _build_pdf("NimbusCloud SaaS Master Services Agreement", sections, out_path)
    return out_path


def main() -> None:
    policy_path = generate_policy_pdf()
    contract_path = generate_contract_pdf()
    print(f"Generated policy PDF:   {policy_path} ({policy_path.stat().st_size} bytes)")
    print(f"Generated contract PDF: {contract_path} ({contract_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

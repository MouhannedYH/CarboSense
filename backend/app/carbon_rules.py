from dataclasses import dataclass
from decimal import Decimal
from typing import Literal

Scope = Literal["Scope 1", "Scope 2", "Scope 3"]
FactorMethod = Literal["activity-factor", "scope2-location-based", "scope2-market-based"]

SCOPE_CATEGORIES: dict[Scope, tuple[str, ...]] = {
    "Scope 1": (
        "Stationary combustion",
        "Mobile combustion",
        "Industrial process emissions",
        "Fugitive emissions",
    ),
    "Scope 2": (
        "Purchased electricity",
        "Purchased steam",
        "Purchased heating",
        "Purchased cooling",
    ),
    "Scope 3": (
        "1. Purchased goods and services",
        "2. Capital goods",
        "3. Fuel- and energy-related activities",
        "4. Upstream transportation and distribution",
        "5. Waste generated in operations",
        "6. Business travel",
        "7. Employee commuting",
        "8. Upstream leased assets",
        "9. Downstream transportation and distribution",
        "10. Processing of sold products",
        "11. Use of sold products",
        "12. End-of-life treatment of sold products",
        "13. Downstream leased assets",
        "14. Franchises",
        "15. Investments",
    ),
}

CORPORATE_GUIDANCE = "https://ghgprotocol.org/standards-guidance"
SCOPE_2_GUIDANCE = "https://ghgprotocol.org/scope-2-guidance"
SCOPE_3_GUIDANCE = "https://ghgprotocol.org/corporate-value-chain-scope-3-standard"


@dataclass(frozen=True)
class MethodRule:
    id: FactorMethod
    name: str
    formula: str
    standard: str
    guidance_url: str
    factor_requirement: str


def methods_for(scope: Scope, category: str) -> list[MethodRule]:
    if category not in SCOPE_CATEGORIES[scope]:
        return []
    if scope == "Scope 2" and category == "Purchased electricity":
        return [
            MethodRule(
                "scope2-location-based",
                "Scope 2 · Location-based",
                "Purchased electricity activity × applicable grid-average factor = kgCO₂e",
                "GHG Protocol Scope 2 Guidance",
                SCOPE_2_GUIDANCE,
                "An applicable grid-average factor for the consumption location and reporting period; factor unit must match the activity unit.",
            ),
            MethodRule(
                "scope2-market-based",
                "Scope 2 · Market-based",
                "Purchased electricity activity × qualifying supplier/product factor = kgCO₂e",
                "GHG Protocol Scope 2 Guidance",
                SCOPE_2_GUIDANCE,
                "A factor supported by qualifying contractual instruments and supplier/product evidence; factor unit must match the activity unit.",
            ),
        ]

    standard = "GHG Protocol Corporate Standard / ISO 14064-1:2018"
    guidance_url = CORPORATE_GUIDANCE
    factor_requirement = "A source-documented factor in kgCO₂e per matching activity unit, suitable for this category and boundary."
    if scope == "Scope 1" and category == "Stationary combustion":
        factor_requirement = "A fuel-specific factor in kgCO₂e per matching fuel/energy unit. The source must state its gases, boundaries, and conversion basis."
    elif scope == "Scope 1" and category == "Mobile combustion":
        factor_requirement = "A vehicle/fuel-appropriate factor in kgCO₂e per matching fuel or distance unit, with the selected method and boundary documented."
    elif scope == "Scope 1" and category == "Industrial process emissions":
        factor_requirement = "A process-specific factor for the reported production/input unit and relevant greenhouse gases; do not substitute a generic fuel factor."
    elif scope == "Scope 1" and category == "Fugitive emissions":
        factor_requirement = "For refrigerants, use leaked mass and a documented gas-specific GWP converted to kgCO₂e/kg refrigerant; record the GWP source and assessment basis."
    elif scope == "Scope 2":
        factor_requirement = "A factor for the purchased energy carrier and matching unit, supported by applicable supplier/grid data and the reporting boundary."
    elif scope == "Scope 3":
        standard = "GHG Protocol Corporate Value Chain (Scope 3) Standard / ISO 14064-1:2018"
        guidance_url = SCOPE_3_GUIDANCE
        factor_requirement = "A category-relevant factor with matching units and a documented method, geography, year, and value-chain boundary. This factor does not classify the activity for you."
    return [
        MethodRule(
            "activity-factor",
            "Activity data × documented emission factor",
            "Activity data × emission factor = kgCO₂e",
            standard,
            guidance_url,
            factor_requirement,
        )
    ]


def calculate(
    scope: Scope,
    category: str,
    method_id: FactorMethod,
    quantity: Decimal,
    unit: str,
    factor_value: Decimal,
    factor_unit: str,
) -> tuple[Decimal, MethodRule]:
    method = next((rule for rule in methods_for(scope, category) if rule.id == method_id), None)
    if method is None:
        raise ValueError("Selected calculation method is not valid for this scope and category.")
    if not quantity.is_finite() or quantity <= 0:
        raise ValueError("Activity data must be greater than zero.")
    if not factor_value.is_finite() or factor_value < 0:
        raise ValueError("Emission factor must not be negative.")
    if not unit.strip() or unit.strip() != factor_unit.strip():
        raise ValueError("Activity and emission factor units must match exactly. Convert activity data before calculating.")
    return quantity * factor_value, method

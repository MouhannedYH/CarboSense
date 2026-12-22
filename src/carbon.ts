export type Scope = "Scope 1" | "Scope 2" | "Scope 3";
export type FactorMethod = "activity-factor" | "scope2-location-based" | "scope2-market-based";

export type MethodRule = {
  id: FactorMethod;
  name: string;
  formula: string;
  standard: string;
  guidanceUrl: string;
  factorRequirement: string;
};

export type FactorForCalculation = {
  id: string;
  scope: Scope;
  category: string;
  methodId: FactorMethod;
  value: number;
  unit: string;
  name: string;
  source: string;
  reference: string;
  sourceUrl: string;
  version: string;
  referenceYear: string;
  region: string;
};

export type CalculationInput = {
  scope: Scope;
  category: string;
  methodId: FactorMethod;
  quantity: number;
  unit: string;
  factor: FactorForCalculation;
};

export type CalculationResult = {
  resultKg: number;
  formula: string;
  method: MethodRule;
};

export const scopeCategories: Record<Scope, string[]> = {
  "Scope 1": [
    "Stationary combustion",
    "Mobile combustion",
    "Industrial process emissions",
    "Fugitive emissions",
  ],
  "Scope 2": ["Purchased electricity", "Purchased steam", "Purchased heating", "Purchased cooling"],
  "Scope 3": [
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
  ],
};

const corporateRule: MethodRule = {
  id: "activity-factor",
  name: "Activity data × documented emission factor",
  formula: "Activity data × emission factor = kgCO₂e",
  standard: "GHG Protocol Corporate Standard / ISO 14064-1:2018",
  guidanceUrl: "https://ghgprotocol.org/standards-guidance",
  factorRequirement: "A source-documented factor in kgCO₂e per matching activity unit, suitable for this category and boundary.",
};

const scope2LocationRule: MethodRule = {
  id: "scope2-location-based",
  name: "Scope 2 · Location-based",
  formula: "Purchased electricity activity × applicable grid-average factor = kgCO₂e",
  standard: "GHG Protocol Scope 2 Guidance",
  guidanceUrl: "https://ghgprotocol.org/scope-2-guidance",
  factorRequirement: "An applicable grid-average factor for the consumption location and reporting period; factor unit must match the activity unit.",
};

const scope2MarketRule: MethodRule = {
  id: "scope2-market-based",
  name: "Scope 2 · Market-based",
  formula: "Purchased electricity activity × qualifying supplier/product factor = kgCO₂e",
  standard: "GHG Protocol Scope 2 Guidance",
  guidanceUrl: "https://ghgprotocol.org/scope-2-guidance",
  factorRequirement: "A factor supported by qualifying contractual instruments and supplier/product evidence; factor unit must match the activity unit.",
};

export function methodsFor(scope: Scope, category: string): MethodRule[] {
  if (!scopeCategories[scope].includes(category)) return [];
  if (scope === "Scope 2" && category === "Purchased electricity") {
    return [scope2LocationRule, scope2MarketRule];
  }
  let factorRequirement = corporateRule.factorRequirement;
  let standard = corporateRule.standard;
  if (scope === "Scope 1" && category === "Stationary combustion") {
    factorRequirement = "A fuel-specific factor in kgCO₂e per matching fuel/energy unit. The source must state its gases, boundaries, and conversion basis.";
  } else if (scope === "Scope 1" && category === "Mobile combustion") {
    factorRequirement = "A vehicle/fuel-appropriate factor in kgCO₂e per matching fuel or distance unit, with the selected method and boundary documented.";
  } else if (scope === "Scope 1" && category === "Industrial process emissions") {
    factorRequirement = "A process-specific factor for the reported production/input unit and relevant greenhouse gases; do not substitute a generic fuel factor.";
  } else if (scope === "Scope 1" && category === "Fugitive emissions") {
    factorRequirement = "For refrigerants, use leaked mass and a documented gas-specific GWP converted to kgCO₂e/kg refrigerant; record the GWP source and assessment basis.";
  } else if (scope === "Scope 2") {
    factorRequirement = "A factor for the purchased energy carrier and matching unit, supported by the applicable supplier or grid data and reporting boundary.";
  } else if (scope === "Scope 3") {
    standard = "GHG Protocol Corporate Value Chain (Scope 3) Standard / ISO 14064-1:2018";
    factorRequirement = "A category-relevant factor with matching units and a documented method, geography, year, and value-chain boundary. This factor does not classify the activity for you.";
  }
  return [{
    ...corporateRule,
    standard,
    guidanceUrl: scope === "Scope 3" ? "https://ghgprotocol.org/corporate-value-chain-scope-3-standard" : corporateRule.guidanceUrl,
    factorRequirement,
  }];
}

export function calculateEmissions(input: CalculationInput): CalculationResult {
  const method = methodsFor(input.scope, input.category).find((candidate) => candidate.id === input.methodId);
  if (!method) {
    throw new Error("The selected calculation method is not valid for this scope and category.");
  }
  if (input.factor.scope !== input.scope || input.factor.category !== input.category || input.factor.methodId !== method.id) {
    throw new Error("The selected emission factor does not match the scope, category, or calculation method.");
  }
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new Error("Activity data must be a finite quantity greater than zero.");
  }
  if (!Number.isFinite(input.factor.value) || input.factor.value < 0) {
    throw new Error("The emission factor must be a finite, non-negative value.");
  }
  if (!input.unit.trim() || input.unit.trim() !== input.factor.unit.trim()) {
    throw new Error("Activity and emission factor units must match exactly. Convert activity data before calculating.");
  }
  if (!/^https:\/\//i.test(input.factor.sourceUrl.trim())) {
    throw new Error("The emission factor must have a secure source URL.");
  }
  if (!input.factor.source.trim() || !input.factor.reference.trim() || !input.factor.version.trim() || !input.factor.referenceYear.trim() || !input.factor.region.trim()) {
    throw new Error("Emission factor source, reference, version, reference year, and region are required.");
  }

  return {
    resultKg: input.quantity * input.factor.value,
    formula: `${input.quantity} ${input.unit.trim()} × ${input.factor.value} kgCO₂e/${input.factor.unit.trim()}`,
    method,
  };
}

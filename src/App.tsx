import { ChangeEvent, FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { calculateEmissions, methodsFor, scopeCategories } from "./carbon";
import type { FactorMethod, Scope } from "./carbon";
import { clearApiSession, loginCompany, registerCompany, sendVerificationCode, verifyEmail } from "./api";
import type { AuthResult } from "./api";

type Role = "public" | "company" | "expert" | "admin";
type Page =
  | "home"
  | "overview"
  | "company"
  | "activities"
  | "calculator"
  | "documents"
  | "emissions"
  | "calculations"
  | "reports"
  | "expert"
  | "goals"
  | "purchases"
  | "notifications"
  | "settings"
  | "services"
  | "academy"
  | "about"
  | "how"
  | "contact"
  | "signin"
  | "register"
  | "verify";
type Factor = {
  id: string;
  name: string;
  scope: Scope;
  category: string;
  methodId: FactorMethod;
  value: number;
  unit: string;
  source: string;
  reference: string;
  sourceUrl: string;
  referenceYear: string;
  region: string;
  version: string;
  approved: boolean;
};
type Entry = {
  id: string;
  activity: string;
  scope: Scope;
  category: string;
  methodId?: FactorMethod;
  methodName?: string;
  formula?: string;
  standard?: string;
  guidanceUrl?: string;
  quantity: number;
  unit: string;
  factorId: string;
  factorName: string;
  factorValue: number;
  factorUnit: string;
  factorSource: string;
  factorSourceUrl?: string;
  factorReferenceYear?: string;
  factorRegion?: string;
  factorVersion: string;
  resultKg: number;
  period: string;
  calculatedAt: string;
};
type DocumentItem = { id: string; name: string; type: string; date: string; size: number };
type Service = { id: string; name: string; detail: string };
type AppState = {
  companyName: string;
  companyCountry: string;
  companyIndustry: string;
  companyEmail: string;
  companySize: string;
  reportingPeriod: string;
  activities: string[];
  factors: Factor[];
  entries: Entry[];
  documents: DocumentItem[];
  services: Service[];
  inquiries: string[];
  assessment: "draft" | "in_review" | "corrections" | "validated";
  expertNote: string;
};

const STORAGE_KEY = "carbosense-local-demo-v1";
const defaultState: AppState = {
  companyName: "Your company",
  companyCountry: "Tunisia",
  companyIndustry: "",
  companyEmail: "",
  companySize: "",
  reportingPeriod: "2026",
  activities: ["General operations"],
  factors: [],
  entries: [],
  documents: [],
  services: [
    { id: "stationary", name: "Stationary combustion", detail: "Scope 1 · Fuel use in boilers, furnaces and generators" },
    { id: "mobile", name: "Mobile combustion", detail: "Scope 1 · Company-owned vehicles and mobile equipment" },
    { id: "electricity", name: "Purchased electricity", detail: "Scope 2 · Location-based electricity assessment" },
    { id: "scope3", name: "Scope 3 assessment", detail: "All 15 value-chain categories, scoped to your organization" },
    { id: "expert", name: "Expert assistance", detail: "Dedicated review and assessment support" },
    { id: "package", name: "Complete footprint package", detail: "A coordinated Scope 1, 2 and 3 assessment" },
  ],
  inquiries: [],
  assessment: "draft",
  expertNote: "",
};

const navByRole: Record<Exclude<Role, "public">, { label: string; page: Page; icon: string }[]> = {
  company: [
    { label: "Overview", page: "overview", icon: "◫" },
    { label: "My company", page: "company", icon: "⌂" },
    { label: "Industrial activities", page: "activities", icon: "▦" },
    { label: "Carbon calculator", page: "calculator", icon: "◉" },
    { label: "Documents", page: "documents", icon: "▤" },
    { label: "Emissions data", page: "emissions", icon: "⌁" },
    { label: "Calculations", page: "calculations", icon: "∑" },
    { label: "Reports", page: "reports", icon: "▧" },
    { label: "Expert assistance", page: "expert", icon: "♧" },
    { label: "Reduction goals", page: "goals", icon: "↗" },
    { label: "Purchases", page: "purchases", icon: "◇" },
    { label: "Notifications", page: "notifications", icon: "◌" },
    { label: "Settings", page: "settings", icon: "⚙" },
  ],
  expert: [
    { label: "Overview", page: "expert", icon: "◫" },
    { label: "Assigned assessment", page: "calculations", icon: "▤" },
    { label: "Documents", page: "documents", icon: "▧" },
    { label: "Emissions data", page: "emissions", icon: "⌁" },
    { label: "Validation history", page: "reports", icon: "◷" },
  ],
  admin: [
    { label: "Overview", page: "overview", icon: "◫" },
    { label: "Companies", page: "company", icon: "⌂" },
    { label: "Assessments", page: "calculations", icon: "▤" },
    { label: "Services & pricing", page: "services", icon: "◇" },
    { label: "Emission factors", page: "settings", icon: "∑" },
    { label: "Platform activity", page: "notifications", icon: "◷" },
  ],
};

const pageTitles: Partial<Record<Page, string>> = {
  overview: "A clearer view of your footprint",
  company: "Company profile",
  activities: "Industrial activities",
  calculator: "Carbon calculator",
  documents: "Documents",
  emissions: "Emissions data",
  calculations: "Calculations & validation",
  reports: "Reports",
  expert: "Expert workspace",
  goals: "Decarbonization goals",
  purchases: "Services & purchases",
  notifications: "Activity & notifications",
  settings: "Settings & factors",
  services: "Services & pricing",
  academy: "Carbon Academy",
};

const workspaceTranslations: Record<string, Partial<Record<Page, string>>> = {
  FR: {
    overview: "Vue d’ensemble",
    company: "Mon entreprise",
    activities: "Activités industrielles",
    calculator: "Calculateur carbone",
    documents: "Documents",
    emissions: "Données d’émissions",
    calculations: "Calculs et validation",
    reports: "Rapports",
    expert: "Espace expert",
    goals: "Objectifs de réduction",
    purchases: "Services et achats",
    notifications: "Notifications",
    settings: "Paramètres et facteurs",
    services: "Services et tarifs",
    academy: "Académie carbone",
  },
  AR: {
    overview: "نظرة عامة",
    company: "شركتي",
    activities: "الأنشطة الصناعية",
    calculator: "حاسبة الكربون",
    documents: "المستندات",
    emissions: "بيانات الانبعاثات",
    calculations: "الحسابات والتحقق",
    reports: "التقارير",
    expert: "مساحة الخبير",
    goals: "أهداف الخفض",
    purchases: "الخدمات والمشتريات",
    notifications: "الإشعارات",
    settings: "الإعدادات وعوامل الانبعاث",
    services: "الخدمات والأسعار",
    academy: "أكاديمية الكربون",
  },
};

function workspaceLabel(page: Page, fallback: string, language: string): string {
  return workspaceTranslations[language]?.[page] ?? fallback;
}

function readState(): AppState {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) return defaultState;
  const parsed = JSON.parse(saved) as Partial<AppState>;
  const factors = (parsed.factors ?? []).map((factor) => {
    const enriched = factor as Factor;
    const evidenceComplete = Boolean(
      enriched.methodId
      && enriched.sourceUrl
      && enriched.sourceUrl.startsWith("https://")
      && enriched.referenceYear
      && enriched.region,
    );
    return {
      ...enriched,
      methodId: enriched.methodId ?? "activity-factor",
      sourceUrl: enriched.sourceUrl ?? "",
      referenceYear: enriched.referenceYear ?? "",
      region: enriched.region ?? "",
      approved: enriched.approved && evidenceComplete,
    };
  });
  const entries = (parsed.entries ?? []).map((entry) => ({
    ...entry,
    methodId: entry.methodId ?? "activity-factor",
    methodName: entry.methodName ?? "Legacy activity × factor (method not recorded)",
    formula: entry.formula ?? `${entry.quantity} ${entry.unit} × ${entry.factorValue} kgCO₂e/${entry.unit}`,
    standard: entry.standard ?? "Methodology metadata not recorded at calculation time",
    guidanceUrl: entry.guidanceUrl ?? "https://ghgprotocol.org/standards-guidance",
    factorSourceUrl: entry.factorSourceUrl ?? "",
    factorReferenceYear: entry.factorReferenceYear ?? "",
    factorRegion: entry.factorRegion ?? "",
  }));
  return { ...defaultState, ...parsed, factors, entries };
}

function formatNumber(value: number, digits = 1): string {
  return new Intl.NumberFormat("en", { maximumFractionDigits: digits }).format(value);
}

export default function App() {
  const [state, setState] = useState<AppState>(readState);
  const [role, setRole] = useState<Role>("public");
  const [page, setPage] = useState<Page>("home");
  const [language, setLanguage] = useState("EN");
  const [notice, setNotice] = useState("");
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");

  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>(
      ".feature-card, .service-preview-grid article, .step, .metric-card, .panel, .scope-section, .intro-band",
    );
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.documentElement.classList.add("motion-ready");
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }),
      { threshold: 0.12 },
    );
    targets.forEach((target) => {
      target.classList.add("reveal-on-scroll");
      observer.observe(target);
    });
    return () => observer.disconnect();
  }, [page, role]);

  function updateState(next: AppState) {
    setState(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3800);
  }

  function enterWorkspace(nextRole: Exclude<Role, "public"> = "company") {
    setRole(nextRole);
    setPage(nextRole === "expert" ? "expert" : "overview");
  }

  function finishAuthentication(result: AuthResult) {
    if (result.tenant) {
      updateState({ ...state, companyName: result.tenant.name, companyCountry: result.tenant.country });
    }
    setRole(result.user.is_platform_admin ? "admin" : "company");
    setPage("overview");
    notify(`Signed in as ${result.user.email}. Company workspace data screens remain in local preview mode.`);
  }

  async function handleLogin(email: string, password: string) {
    finishAuthentication(await loginCompany({ email, password }));
  }

  async function handleRegistration(payload: { email: string; password: string; fullName: string; companyName: string }) {
    const result = await registerCompany({
      email: payload.email,
      password: payload.password,
      full_name: payload.fullName,
      company_name: payload.companyName,
      country: "TN",
    });
    setPendingVerificationEmail(result.email);
    setPage("verify");
  }

  const totals = useMemo(() => {
    const sum = (scope: Scope) => state.entries
      .filter((entry) => entry.scope === scope
        && entry.period === state.reportingPeriod
        && !(entry.scope === "Scope 2" && entry.category === "Purchased electricity" && entry.methodId === "scope2-market-based"))
      .reduce((acc, entry) => acc + entry.resultKg, 0) / 1000;
    return { "Scope 1": sum("Scope 1"), "Scope 2": sum("Scope 2"), "Scope 3": sum("Scope 3") };
  }, [state.entries, state.reportingPeriod]);

  const totalTonnes = totals["Scope 1"] + totals["Scope 2"] + totals["Scope 3"];
  const activeFactors = state.factors.filter((factor) => factor.approved);
  return (
    <div className={language === "AR" ? "app rtl" : "app"}>
      {role === "public" ? (
        <PublicSite
          page={page}
          language={language}
          onLanguage={setLanguage}
          onNavigate={setPage}
          onEnter={() => setPage("signin")}
          onStart={() => setPage("register")}
          onLogin={handleLogin}
          onRegister={handleRegistration}
          pendingEmail={pendingVerificationEmail}
          onPendingEmail={setPendingVerificationEmail}
          onNotify={notify}
        />
      ) : (
        <div className="workspace">
          <aside className="sidebar">
            <button className="brand brand-sidebar" onClick={() => setPage("overview")} aria-label="CarboSense overview">
              <span className="brand-mark">C<span>.</span></span>
              <span className="brand-name">carbosense<small>MEASURE · UNDERSTAND · REDUCE</small></span>
            </button>
            <div className="workspace-label">WORKSPACE</div>
            {role === "company" && (
              <div className="company-select"><span className="company-monogram">{state.companyName.slice(0, 1).toUpperCase()}</span><span>{state.companyName}<small>Tunisia · Workspace</small></span><b>⌄</b></div>
            )}
            <nav className="side-nav" aria-label="Workspace navigation">
              {navByRole[role].map((item) => (
                <button className={page === item.page ? "nav-item active" : "nav-item"} key={item.page} onClick={() => setPage(item.page)}>
                  <span className="nav-icon">{item.icon}</span>{workspaceLabel(item.page, item.label, language)}
                  {item.page === "notifications" && state.inquiries.length > 0 && <span className="nav-count">{state.inquiries.length}</span>}
                </button>
              ))}
              <div className="nav-divider" />
              <button className="nav-item" onClick={() => setPage("academy")}><span className="nav-icon">✳</span>{workspaceLabel("academy", "Carbon Academy", language)}</button>
              <button className="nav-item" onClick={() => { setRole("public"); setPage("home"); }}><span className="nav-icon">↗</span>{language === "FR" ? "Site public" : language === "AR" ? "الموقع العام" : "Public website"}</button>
            </nav>
            <div className="sidebar-bottom">
              <div className="sidebar-help"><span className="help-dot">?</span><span>Need a hand?<small>Explore our help center</small></span><b>↗</b></div>
              <div className="user-mini"><div className="avatar">AM</div><span>Amira Mansour<small>{role === "admin" ? "Platform admin" : role === "expert" ? "Carbon expert" : "Company owner"}</small></span><button aria-label="Sign out" onClick={() => { clearApiSession(); setRole("public"); setPage("home"); }}>↗</button></div>
            </div>
          </aside>
          <main className="main-panel">
            <header className="topbar">
              <div className="breadcrumb"><span>Workspace</span><i>/</i><b>{workspaceLabel(page, pageTitles[page] ?? "Carbon Academy", language)}</b></div>
              <div className="top-actions">
                <span className="demo-pill"><span />Local demo</span>
                <select className="language-select" value={language} onChange={(event) => setLanguage(event.target.value)} aria-label="Preview language">
                  <option>EN</option><option>FR</option><option>AR</option>
                </select>
                <label className="role-picker"><span>Preview</span><select value={role} onChange={(event) => enterWorkspace(event.target.value as Exclude<Role, "public">)} aria-label="Preview workspace role"><option value="company">Company</option><option value="expert">Expert</option><option value="admin">Admin</option></select></label>
                <button className="icon-button" aria-label="Notifications" onClick={() => setPage("notifications")}>♧<span className="notification-dot" /></button>
                <button className="avatar top-avatar" aria-label="Open company profile" onClick={() => setPage("company")}>AM</button>
              </div>
            </header>
            <div className="content">
              {page === "overview" && <Overview state={state} totals={totals} totalTonnes={totalTonnes} onNavigate={setPage} />}
              {page === "company" && <CompanyPage state={state} onSave={updateState} onNotify={notify} role={role} />}
              {page === "activities" && <ActivitiesPage state={state} onSave={updateState} onNotify={notify} />}
              {page === "calculator" && <CalculatorPage state={state} activeFactors={activeFactors} onSave={updateState} onNotify={notify} />}
              {page === "documents" && <DocumentsPage state={state} onSave={updateState} onNotify={notify} />}
              {page === "emissions" && <EmissionsPage state={state} totals={totals} totalTonnes={totalTonnes} />}
              {page === "calculations" && <CalculationsPage state={state} onSave={updateState} onNotify={notify} role={role} />}
              {page === "reports" && <ReportsPage state={state} onNotify={notify} />}
              {page === "expert" && <ExpertPage state={state} onSave={updateState} onNotify={notify} />}
              {page === "goals" && <GoalsPage />}
              {page === "purchases" && <PurchasesPage state={state} onSave={updateState} onNotify={notify} />}
              {page === "notifications" && <NotificationsPage state={state} />}
              {page === "settings" && <FactorsPage state={state} onSave={updateState} onNotify={notify} role={role} />}
              {page === "services" && <ServicesPage state={state} onSave={updateState} onNotify={notify} admin />}
              {page === "academy" && <AcademyPage onNotify={notify} />}
            </div>
          </main>
        </div>
      )}
      {notice && <div className="toast" role="status">{notice}</div>}
    </div>
  );
}

function PublicSite(props: {
  page: Page;
  language: string;
  onLanguage: (language: string) => void;
  onNavigate: (page: Page) => void;
  onEnter: () => void;
  onStart: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (payload: { email: string; password: string; fullName: string; companyName: string }) => Promise<void>;
  pendingEmail: string;
  onPendingEmail: (email: string) => void;
  onNotify: (message: string) => void;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [formSent, setFormSent] = useState(false);
  const [heroSlide, setHeroSlide] = useState(0);
  const copy = {
    EN: {
      about: "About us", services: "Services", how: "How it works", academy: "Carbon Academy", experts: "Experts", contact: "Contact",
      signIn: "Sign in", getStarted: "Get started", eyebrow: "CARBON CLARITY FOR INDUSTRY",
      heroLead: "Understand your footprint.", heroEmphasis: "Shape what comes next.",
      subtitle: "A clearer way for industrial businesses to measure emissions, make confident decisions, and move towards a more sustainable future.",
      start: "Start your assessment", explore: "Explore our services",
    },
    FR: {
      about: "À propos", services: "Services", how: "Comment ça marche", academy: "Académie carbone", experts: "Experts", contact: "Contact",
      signIn: "Connexion", getStarted: "Commencer", eyebrow: "LA CLARTÉ CARBONE POUR L’INDUSTRIE",
      heroLead: "Comprenez votre empreinte.", heroEmphasis: "Préparez la suite.",
      subtitle: "Une approche plus claire pour mesurer les émissions industrielles, prendre des décisions éclairées et progresser vers un avenir plus durable.",
      start: "Commencer l’évaluation", explore: "Découvrir nos services",
    },
    AR: {
      about: "من نحن", services: "الخدمات", how: "كيف نعمل", academy: "أكاديمية الكربون", experts: "الخبراء", contact: "اتصل بنا",
      signIn: "تسجيل الدخول", getStarted: "ابدأ الآن", eyebrow: "وضوح الكربون للصناعة",
      heroLead: "افهم بصمتك الكربونية.", heroEmphasis: "واصنع الخطوة التالية.",
      subtitle: "طريقة أوضح للمؤسسات الصناعية لقياس الانبعاثات واتخاذ قرارات واثقة والتقدم نحو مستقبل أكثر استدامة.",
      start: "ابدأ التقييم", explore: "اكتشف خدماتنا",
    },
  }[props.language as "EN" | "FR" | "AR"];
  const heroSlides = [
    { image: "/industrial-landscape.svg", label: "INDUSTRIAL OPERATIONS", caption: "See activity in context" },
    { image: "/wind-landscape.svg", label: "ENERGY TRANSITION", caption: "Understand purchased energy" },
    { image: "/factory-floor.svg", label: "PRODUCTION SYSTEMS", caption: "Connect data to process" },
  ];
  useEffect(() => {
    if (props.page !== "home" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setHeroSlide((current) => (current + 1) % heroSlides.length), 6500);
    return () => window.clearInterval(timer);
  }, [props.page, heroSlides.length]);
  function submitContact(event: FormEvent) {
    event.preventDefault();
    setFormSent(true);
    props.onNotify("Thanks — your message is ready for the CarboSense team.");
  }
  if (props.page === "signin") return <SignIn onSubmit={props.onLogin} onBack={() => props.onNavigate("home")} onRegister={() => props.onNavigate("register")} onVerification={(email) => { props.onPendingEmail(email); props.onNavigate("verify"); }} />;
  if (props.page === "register") return <RegisterCompany onSubmit={props.onRegister} onBack={() => props.onNavigate("home")} onSignIn={() => props.onNavigate("signin")} />;
  if (props.page === "verify") return <VerifyEmail initialEmail={props.pendingEmail} onBack={() => props.onNavigate("signin")} onVerified={() => props.onNavigate("signin")} />;
  const nav = [
    [copy.about, "about"],
    [copy.services, "services"],
    [copy.how, "how"],
    [copy.academy, "academy"],
    [copy.experts, "services"],
    [copy.contact, "contact"],
  ] as const;
  return (
    <div className="public-site">
      <header className="public-header">
        <button className="brand" onClick={() => props.onNavigate("home")} aria-label="CarboSense home">
          <span className="brand-mark">C<span>.</span></span><span className="brand-name">carbosense<small>MEASURE · UNDERSTAND · REDUCE</small></span>
        </button>
        <nav className={mobileOpen ? "public-nav open" : "public-nav"} aria-label="Main navigation">
          {nav.map(([label, destination]) => <button key={label} onClick={() => { props.onNavigate(destination); setMobileOpen(false); }}>{label}</button>)}
        </nav>
        <div className="public-actions">
          <select className="language-select" value={props.language} onChange={(event) => props.onLanguage(event.target.value)} aria-label="Preview language">
            <option>EN</option><option>FR</option><option>AR</option>
          </select>
          <button className="text-button sign-in" onClick={props.onEnter}>{copy.signIn}</button>
          <button className="button button-dark button-small" onClick={props.onStart}>{copy.getStarted} <span>↗</span></button>
        </div>
        <button className="menu-toggle" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle navigation">{mobileOpen ? "×" : "☰"}</button>
      </header>

      {props.page === "home" && <>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" />{copy.eyebrow}</div>
            <h1>{copy.heroLead}<br /><em>{copy.heroEmphasis}</em></h1>
            <p className="hero-subtitle">{copy.subtitle}</p>
            <div className="hero-cta"><button className="button button-dark" onClick={props.onStart}>{copy.start} <span>↗</span></button><button className="button button-outline" onClick={() => props.onNavigate("services")}>{copy.explore} <span>→</span></button></div>
            <div className="hero-proof"><div className="avatar-stack"><span>✳</span><span>↗</span><span>◌</span></div><p>Built for industry. Grounded in clarity.<br /><small>From first data point to expert-reviewed insight.</small></p></div>
          </div>
          <div className="hero-art">
            <img key={heroSlides[heroSlide].image} className="hero-visual" src={heroSlides[heroSlide].image} alt={heroSlides[heroSlide].caption} />
            <div className="image-wash" />
            <div className="hero-art-label"><span className="live-indicator" />{heroSlides[heroSlide].label}</div>
            <div className="floating-note"><span className="note-icon">↗</span><span>Progress, made visible<small>Measure what matters</small></span></div>
            <div className="hero-data-card"><span>YOUR WORKFLOW</span><b>Activity data <i>→</i> Clearer decisions</b><div><span /><span /><span /></div></div>
            <div className="hero-index">0{heroSlide + 1} <span>/</span> 03</div>
            <div className="hero-slide-controls" role="group" aria-label="Hero visual selection">
              {heroSlides.map((slide, index) => <button key={slide.label} className={index === heroSlide ? "hero-slide active" : "hero-slide"} aria-label={`Show ${slide.label.toLowerCase()}`} aria-pressed={index === heroSlide} onClick={() => setHeroSlide(index)}><span>{String(index + 1).padStart(2, "0")}</span><i /></button>)}
            </div>
          </div>
          <div className="hero-bottom"><span>01 — A PRACTICAL START TO DECARBONIZATION</span><span>SCROLL TO EXPLORE ↓</span></div>
        </section>
        <section className="intro-band">
          <div className="section-kicker">THE CHALLENGE</div><h2>Good decisions begin<br />with <em>good information.</em></h2>
          <div className="intro-right"><p>Industrial teams are asked to act on their emissions—often before they have a clear, connected picture of where those emissions come from.</p><button className="arrow-link" onClick={() => props.onNavigate("about")}>Get to know us <span>↗</span></button></div>
        </section>
        <section className="feature-section">
          <div className="section-heading"><div><div className="section-kicker">A MORE THOUGHTFUL APPROACH</div><h2>From scattered data<br />to <em>meaningful direction.</em></h2></div><p>Bring your activity data, calculations, and expert review into one considered workflow.</p></div>
          <div className="feature-grid">
            {[
              ["01", "Measure with context", "Organize operational data by activity and reporting period, with scope boundaries that stay clear.", "◎"],
              ["02", "Understand every result", "Keep each calculation traceable to its activity data, emission factor, source, and version.", "⌁"],
              ["03", "Move forward together", "Work with an expert to review assumptions, validate findings, and identify practical next steps.", "↗"],
            ].map(([number, title, description, icon]) => <article className="feature-card" key={number}><div className="feature-card-top"><span>{number} / 03</span><b>{icon}</b></div><h3>{title}</h3><p>{description}</p><div className="card-underline" /></article>)}
          </div>
        </section>
        <section className="scope-section">
          <div className="scope-image"><img src="/wind-landscape.svg" alt="Illustration of wind turbines across a green landscape" /><span>THE WHOLE PICTURE, IN THREE SCOPES</span></div>
          <div className="scope-copy"><div className="section-kicker">A SHARED FRAMEWORK</div><h2>See the whole<br /><em>emissions picture.</em></h2><p>Understand the sources within your operations and across your value chain using the three scopes of the GHG Protocol.</p>
            <div className="scope-list"><div><span>01</span><b>Scope 1</b><small>Direct emissions from sources you own or control.</small><i>→</i></div><div><span>02</span><b>Scope 2</b><small>Emissions from purchased electricity, heat, steam, and cooling.</small><i>→</i></div><div><span>03</span><b>Scope 3</b><small>Other indirect emissions across your value chain.</small><i>→</i></div></div>
          </div>
        </section>
        <section className="services-preview"><div className="section-heading"><div><div className="section-kicker">WHAT WE DO</div><h2>Support for every<br /><em>step of the journey.</em></h2></div><button className="arrow-link" onClick={() => props.onNavigate("services")}>All services <span>↗</span></button></div>
          <div className="service-preview-grid"><article><span>01 · MEASURE</span><h3>Carbon assessment</h3><p>A structured view of emissions across your operations and value chain.</p></article><article><span>02 · MAKE SENSE</span><h3>Data & documentation</h3><p>Keep source documents and activity data connected to their calculations.</p></article><article><span>03 · MOVE FORWARD</span><h3>Expert guidance</h3><p>Bring a specialist into the process when you need another perspective.</p></article><article><span>04 · BUILD CAPABILITY</span><h3>Carbon Academy</h3><p>Learn the fundamentals of footprint measurement and decarbonization.</p></article></div>
        </section>
        <section className="steps-section"><div className="section-kicker">HOW IT WORKS</div><div className="steps-heading"><h2>Make progress,<br /><em>step by step.</em></h2><button className="arrow-link" onClick={() => props.onNavigate("how")}>Explore the process <span>↗</span></button></div><div className="steps-track">{["Create your workspace", "Choose your assessment", "Add data & documents", "Calculate and review", "Understand what’s next"].map((item, index) => <div className="step" key={item}><span>0{index + 1}</span><b>{item}</b><i /></div>)}</div></section>
        <section className="academy-callout"><div><div className="section-kicker">CARBON ACADEMY</div><h2>Better decisions<br />start with <em>understanding.</em></h2><p>Build your team's carbon literacy with approachable introductory learning and expert-led programs.</p><button className="button button-light" onClick={() => props.onNavigate("academy")}>Explore the Academy <span>↗</span></button></div><div className="academy-art"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><span className="academy-symbol">C</span><span className="academy-caption">LEARN · APPLY · ADVANCE</span></div></section>
        <section className="cta-section"><div className="section-kicker">YOUR NEXT STEP</div><h2>Start with a clearer<br /><em>understanding.</em></h2><p>Build a more confident picture of your company's carbon footprint.</p><button className="button button-dark" onClick={props.onStart}>Create your workspace <span>↗</span></button><small>No paid plan required to get started.</small></section>
      </>}
      {props.page === "about" && <PublicEditorial title={<>A more practical path<br />to <em>industrial clarity.</em></>} kicker="ABOUT CARBOSENSE" paragraphs={["CarboSense is being built to make carbon footprint assessment more accessible, understandable, and useful for industrial businesses in Tunisia.", "We bring activity data, transparent calculations, and expert review together—so companies can see how their footprint is measured and where better information can lead."]} />}
      {props.page === "how" && <PublicEditorial title={<>From first question<br />to <em>informed action.</em></>} kicker="HOW IT WORKS" paragraphs={["Create a workspace, define your industrial activities, and choose the assessment support that suits your needs.", "Add activity data and supporting documents. Calculations use approved, traceable emission factors; company-confirmed inputs and expert validation remain visible steps in the process.", "Review your results, understand data limitations, and use the findings to guide practical next steps."]} />}
      {props.page === "services" && <div className="public-content-page"><div className="section-kicker">SERVICES, SHAPED AROUND YOUR NEEDS</div><h1>Start where you are.<br /><em>Build from there.</em></h1><p className="public-lede">Choose a focused assessment, expert support, or a more complete view of your footprint. Pricing is confirmed during consultation.</p><div className="public-service-grid">{defaultState.services.map((service, index) => <article key={service.id}><span>0{index + 1} / SERVICE</span><h3>{service.name}</h3><p>{service.detail}</p><b>Pricing on request</b><button className="arrow-link" onClick={props.onEnter}>Discuss this service <span>↗</span></button></article>)}</div></div>}
      {props.page === "academy" && <div className="public-content-page"><div className="section-kicker">CARBON ACADEMY</div><h1>Build knowledge<br /><em>that moves work forward.</em></h1><p className="public-lede">Explore introductory learning on carbon footprints, greenhouse gases, the three scopes, and industrial decarbonization.</p><AcademyPage onNotify={props.onNotify} publicView /></div>}
      {props.page === "contact" && <div className="contact-page"><div><div className="section-kicker">LET'S TALK</div><h1>Good work starts<br />with a <em>conversation.</em></h1><p>Tell us a little about your needs. Our team can help you explore the right next step.</p><div className="contact-detail"><span>EMAIL</span><b>hello@carbosense.tn</b></div><div className="contact-detail"><span>LOCATION</span><b>Tunis, Tunisia</b></div></div><form className="contact-form" onSubmit={submitContact}><label>Your name<input value={company} onChange={(e) => setCompany(e.target.value)} required placeholder="Name" /></label><label>Work email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@company.com" /></label><label>How can we help?<textarea required rows={4} placeholder="Tell us what you're looking to understand…" /></label><button className="button button-dark" type="submit">{formSent ? "Message received" : "Send your message"} <span>↗</span></button><small>This demo does not send data to a server.</small></form></div>}
      <footer className="public-footer"><div className="footer-top"><button className="brand" onClick={() => props.onNavigate("home")}><span className="brand-mark">C<span>.</span></span><span className="brand-name">carbosense<small>MEASURE · UNDERSTAND · REDUCE</small></span></button><p>Clarity for a changing climate.<br />Built for industry in Tunisia.</p><div><span>EXPLORE</span><button onClick={() => props.onNavigate("services")}>Services</button><button onClick={() => props.onNavigate("academy")}>Academy</button><button onClick={() => props.onNavigate("contact")}>Contact</button></div><div><span>FOLLOW ALONG</span><a href="mailto:hello@carbosense.tn">Email us ↗</a></div></div><div className="footer-bottom"><span>© 2026 CarboSense · Product concept preview</span><span>Language preview: navigation and hero · FR / EN / AR</span></div></footer>
    </div>
  );
}

function PublicEditorial({ title, kicker, paragraphs }: { title: ReactNode; kicker: string; paragraphs: string[] }) {
  return <section className="editorial-page"><div className="section-kicker">{kicker}</div><h1>{title}</h1><div className="editorial-body">{paragraphs.map((text) => <p key={text}>{text}</p>)}</div><div className="editorial-note"><span>OUR PRINCIPLE</span><b>Transparent methods. Traceable data. Progress at your pace.</b></div></section>;
}

function SignIn({ onSubmit, onBack, onRegister, onVerification }: { onSubmit: (email: string, password: string) => Promise<void>; onBack: () => void; onRegister: () => void; onVerification: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await onSubmit(email.trim(), password);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to sign in.";
      setError(message);
      if (message.toLowerCase().includes("verify your email") || message.toLowerCase().includes("not verified")) {
        onVerification(email.trim());
      }
    } finally {
      setSubmitting(false);
    }
  }
  return <div className="signin-screen"><button className="brand" onClick={onBack}><span className="brand-mark">C<span>.</span></span><span className="brand-name">carbosense<small>MEASURE · UNDERSTAND · REDUCE</small></span></button><form className="signin-card" onSubmit={submit}><div className="section-kicker">WELCOME BACK</div><h1>Your work,<br /><em>all in one place.</em></h1><p>Sign in to your CarboSense workspace.</p><label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@company.com" /></label><label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={12} placeholder="Enter your password" /></label>{error && <div className="auth-error" role="alert">{error}</div>}<button className="button button-dark signin-submit" type="submit" disabled={submitting}>{submitting ? "Signing in…" : "Continue to workspace"} <span>↗</span></button><div className="signin-demo"><b>Secure API sign-in</b><span>Credentials are verified by the CarboSense backend. Access tokens stay in this browser session.</span></div><button className="text-button back-link" type="button" onClick={onRegister}>Create a company workspace</button><button className="text-button back-link" type="button" onClick={onBack}>← Back to CarboSense</button></form></div>;
}

function RegisterCompany({ onSubmit, onBack, onSignIn }: { onSubmit: (payload: { email: string; password: string; fullName: string; companyName: string }) => Promise<void>; onBack: () => void; onSignIn: () => void }) {
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await onSubmit({ email: email.trim(), password, fullName: fullName.trim(), companyName: companyName.trim() });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to create the company workspace.");
    } finally {
      setSubmitting(false);
    }
  }
  return <div className="signin-screen"><button className="brand" onClick={onBack}><span className="brand-mark">C<span>.</span></span><span className="brand-name">carbosense<small>MEASURE · UNDERSTAND · REDUCE</small></span></button><form className="signin-card" onSubmit={submit}><div className="section-kicker">START WITH A CLEARER PICTURE</div><h1>Create your<br /><em>company workspace.</em></h1><p>Your account and company workspace will be created on the CarboSense API.</p><label>Contact person<input value={fullName} onChange={(event) => setFullName(event.target.value)} required maxLength={200} placeholder="Your full name" /></label><label>Company name<input value={companyName} onChange={(event) => setCompanyName(event.target.value)} required maxLength={200} placeholder="Your industrial company" /></label><label>Work email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@company.com" /></label><label>Password · at least 12 characters<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={12} maxLength={128} placeholder="Create a strong password" /></label>{error && <div className="auth-error" role="alert">{error}</div>}<button className="button button-dark signin-submit" type="submit" disabled={submitting}>{submitting ? "Creating workspace…" : "Create free workspace"} <span>↗</span></button>  <div className="signin-demo"><b>Tunisia workspace</b><span>A 6-digit verification code will be sent to your email before sign-in is enabled.</span></div><button className="text-button back-link" type="button" onClick={onSignIn}>Already registered? Sign in</button></form></div>;}

function VerifyEmail({ initialEmail, onBack, onVerified }: { initialEmail: string; onBack: () => void; onVerified: () => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  async function resend() {
    setError("");
    setMessage("");
    try {
      const result = await sendVerificationCode(email.trim());
      setMessage(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to resend the code.");
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      await verifyEmail(email.trim(), code.trim());
      setMessage("Email verified. You can now sign in.");
      window.setTimeout(onVerified, 700);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to verify the email.");
    } finally {
      setSubmitting(false);
    }
  }
  return <div className="signin-screen"><button className="brand" onClick={onBack}><span className="brand-mark">C<span>.</span></span><span className="brand-name">carbosense<small>MEASURE · UNDERSTAND · REDUCE</small></span></button><form className="signin-card" onSubmit={submit}><div className="section-kicker">ONE LAST SECURITY STEP</div><h1>Verify your<br /><em>email address.</em></h1><p>Enter the 6-digit code sent to your email. The code expires after 10 minutes.</p><label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="you@company.com" /></label><label>6-digit verification code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, ""))} required placeholder="000000" /></label>{error && <div className="auth-error" role="alert">{error}</div>}{message && <div className="auth-success" role="status">{message}</div>}<button className="button button-dark signin-submit" type="submit" disabled={submitting || code.length !== 6}>{submitting ? "Verifying…" : "Verify email"} <span>✓</span></button><button className="text-button back-link" type="button" onClick={resend}>Resend verification code</button><button className="text-button back-link" type="button" onClick={onBack}>← Back to sign in</button></form></div>;
}

function PageHeader({ kicker, title, description, action }: { kicker?: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div>{kicker && <div className="section-kicker">{kicker}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="heading-action">{action}</div>}</div>;
}

function Overview({ state, totals, totalTonnes, onNavigate }: { state: AppState; totals: Record<Scope, number>; totalTonnes: number; onNavigate: (page: Page) => void }) {
  const periodEntries = state.entries.filter((entry) => entry.period === state.reportingPeriod);
  const baselineEntries = periodEntries.filter((entry) => !(entry.scope === "Scope 2" && entry.category === "Purchased electricity" && entry.methodId === "scope2-market-based"));
  const alternativeMarketBased = periodEntries
    .filter((entry) => entry.scope === "Scope 2" && entry.category === "Purchased electricity" && entry.methodId === "scope2-market-based")
    .reduce((sum, entry) => sum + entry.resultKg, 0) / 1000;
  const entries = periodEntries.length;
  const baselineScopeCounts = (["Scope 1", "Scope 2", "Scope 3"] as Scope[]).reduce<Record<Scope, number>>((result, scope) => {
    result[scope] = baselineEntries.filter((entry) => entry.scope === scope).length;
    return result;
  }, { "Scope 1": 0, "Scope 2": 0, "Scope 3": 0 });
  const statusText = { draft: "Not submitted", in_review: "Expert review in progress", corrections: "Corrections requested", validated: "Expert validated" }[state.assessment];
  const scopeValues: { scope: Scope; value: number; color: string }[] = [
    { scope: "Scope 1", value: totals["Scope 1"], color: "#71866a" },
    { scope: "Scope 2", value: totals["Scope 2"], color: "#b69e68" },
    { scope: "Scope 3", value: totals["Scope 3"], color: "#77929a" },
  ];
  let chartOffset = 0;
  const scopeGradient = scopeValues.map(({ value, color }) => {
    const start = chartOffset;
    chartOffset += totalTonnes > 0 ? (value / totalTonnes) * 100 : 0;
    return `${color} ${start}% ${chartOffset}%`;
  }).join(", ");
  const categoryTotals = baselineEntries.reduce<Record<string, { scope: Scope; category: string; value: number }>>((result, entry) => {
    const key = `${entry.scope}:${entry.category}`;
    const existing = result[key];
    result[key] = {
      scope: entry.scope,
      category: entry.category,
      value: (existing?.value ?? 0) + entry.resultKg / 1000,
    };
    return result;
  }, {});
  const categoryRows = Object.values(categoryTotals).sort((a, b) => b.value - a.value);
  const maxCategoryValue = Math.max(...categoryRows.map((item) => item.value), 0);
  const checklist: [string, string, boolean][] = [
    ["01", "Set up your company", true],
    ["02", "Add activities", state.activities.length > 1],
    ["03", "Add activity data", entries > 0],
    ["04", "Request expert review", state.assessment !== "draft"],
    ["05", "Validate your results", state.assessment === "validated"],
  ];
  const completedSteps = checklist.filter(([, , completed]) => completed).length;
  return <>
    <PageHeader kicker={`COMPANY WORKSPACE · ${state.reportingPeriod} REPORTING PERIOD`} title="A clearer view of your footprint" description={`Welcome back. Here’s where ${state.companyName} stands on its carbon assessment.`} action={<button className="button button-dark" onClick={() => onNavigate("calculator")}>Add activity data <span>＋</span></button>} />
    <div className="status-banner"><span className="status-icon">✳</span><span><b>{statusText}</b><small>{entries ? `${entries} activity record${entries === 1 ? "" : "s"} recorded` : "Add activity data and approved factors to build your first emissions picture."}</small></span><button onClick={() => onNavigate("calculations")}>View progress <span>→</span></button></div>
    <div className="metrics-grid">
      <MetricCard label="Total emissions" value={baselineEntries.length ? formatNumber(totalTonnes, 3) : "—"} unit="tCO₂e" note={baselineEntries.length ? `${baselineEntries.length} location-based/other records` : alternativeMarketBased ? "Market-based Scope 2 is shown separately" : "No calculations yet"} main />
      <MetricCard label="Scope 1 · Direct" value={baselineScopeCounts["Scope 1"] ? formatNumber(totals["Scope 1"], 3) : "—"} unit="tCO₂e" note="Owned or controlled sources" />
      <MetricCard label="Scope 2 · Energy" value={baselineScopeCounts["Scope 2"] ? formatNumber(totals["Scope 2"], 3) : "—"} unit="tCO₂e" note={alternativeMarketBased && !baselineScopeCounts["Scope 2"] ? "Market-based result shown separately" : "Purchased energy"} />
      <MetricCard label="Scope 3 · Value chain" value={baselineScopeCounts["Scope 3"] ? formatNumber(totals["Scope 3"], 3) : "—"} unit="tCO₂e" note="Other indirect sources" />
    </div>
    <div className="dashboard-grid">
      <section className="panel trend-panel"><div className="panel-head"><div><span className="panel-kicker">EMISSIONS OVERVIEW</span><h2>Your assessment</h2></div><button className="select-like" onClick={() => onNavigate("emissions")}>{state.reportingPeriod} reporting period⌄</button></div><div className="chart-area">
        {baselineEntries.length ? <div className="bar-chart">{(["Scope 1", "Scope 2", "Scope 3"] as Scope[]).map((scope) => { const max = Math.max(...Object.values(totals), 0.001); const height = Math.max(12, (totals[scope] / max) * 145); return <div className="bar-col" key={scope}><span>{formatNumber(totals[scope], 3)} t</span><div className={`bar bar-${scope.replace(" ", "").toLowerCase()}`} style={{ height: `${height}px` }} /><small>{scope}</small></div>; })}<div className="chart-legend"><span>● Your recorded emissions</span><small>Market-based electricity is disclosed separately, not added to location-based totals.</small></div></div> : <div className="empty-chart"><div className="empty-chart-mark">⌁</div><b>{alternativeMarketBased ? "Alternative Scope 2 result recorded." : "Your emissions story starts here."}</b><p>{alternativeMarketBased ? "Market-based electricity results are shown separately to avoid adding alternative Scope 2 accounting methods together." : "As you add data and calculate emissions, a scope-by-scope view will appear here."}</p><button className="text-button" onClick={() => onNavigate("calculator")}>Open the calculator <span>→</span></button></div>}
      </div></section>
      <section className="panel progress-panel"><div className="panel-head"><div><span className="panel-kicker">ASSESSMENT PROGRESS</span><h2>Small steps add up.</h2></div><span className="progress-ring">{completedSteps * 20}%</span></div><div className="progress-track"><span style={{ width: `${completedSteps * 20}%` }} /></div><div className="progress-caption"><span>{completedSteps * 20}% complete</span><span>{completedSteps}/5 steps</span></div><div className="check-list">{checklist.map(([number, label, done]) => <div key={number} className={done ? "check-row done" : "check-row"}><span>{done ? "✓" : number}</span><b>{label}</b><i>{done ? "Complete" : "To do"}</i></div>)}</div></section>
    </div>
    <div className="dashboard-grid insights-grid">
      <section className="panel insight-panel">
        <div className="panel-head"><div><span className="panel-kicker">SCOPE COMPOSITION</span><h2>Where emissions sit.</h2></div><span className="chart-period">{state.reportingPeriod} · tCO₂e</span></div>
        {baselineEntries.length ? <div className="donut-layout">
          <div className="scope-donut" role="img" aria-label={`Scope composition, total ${formatNumber(totalTonnes, 3)} tonnes of CO2 equivalent`} style={{ background: totalTonnes > 0 ? `conic-gradient(${scopeGradient})` : "#e8e8df" }}>
            <div className="donut-hole"><b>{formatNumber(totalTonnes, 3)}</b><small>tCO₂e total</small></div>
          </div>
          <div className="donut-legend">{scopeValues.map(({ scope, value, color }) => <div className="donut-legend-row" key={scope}><span className="legend-swatch" style={{ backgroundColor: color }} /><b>{scope}</b><span>{formatNumber(value, 3)} t</span><small>{totalTonnes ? formatNumber((value / totalTonnes) * 100, 1) : "0"}%</small></div>)}</div>
        </div> : <div className="chart-empty-inline">Add calculated activity records to see scope composition.</div>}
      </section>
      <section className="panel insight-panel">
        <div className="panel-head"><div><span className="panel-kicker">EMISSIONS BY CATEGORY</span><h2>Understand the sources.</h2></div><span className="chart-period">{categoryRows.length} categories</span></div>
        {categoryRows.length ? <div className="category-chart">{categoryRows.slice(0, 5).map((item) => <div className="category-bar-row" key={`${item.scope}-${item.category}`}><div className="category-bar-label"><span>{item.category}</span><b>{formatNumber(item.value, 3)} t</b></div><div className="category-track"><span className={`category-fill ${item.scope.replace(" ", "").toLowerCase()}`} style={{ width: `${Math.max(1, (item.value / maxCategoryValue) * 100)}%` }} /></div><small>{item.scope} · {state.reportingPeriod}</small></div>)}{alternativeMarketBased > 0 && <div className="alternative-result"><b>Scope 2 market-based disclosure: {formatNumber(alternativeMarketBased, 3)} tCO₂e</b><small>Shown separately and excluded from the location-based total to avoid double counting alternative electricity methods.</small></div>}</div> : <div className="chart-empty-inline">{alternativeMarketBased ? `Market-based electricity: ${formatNumber(alternativeMarketBased, 3)} tCO₂e, shown separately.` : "Category comparisons will appear after you save calculations."}</div>}
      </section>
    </div>
    <div className="dashboard-grid lower-grid"><section className="panel table-panel"><div className="panel-head"><div><span className="panel-kicker">RECENT ACTIVITY</span><h2>Latest calculations</h2></div><button className="text-button" onClick={() => onNavigate("calculations")}>View all →</button></div>{entries ? <div className="table-scroll"><table><thead><tr><th>ACTIVITY</th><th>SCOPE / METHOD</th><th>PERIOD</th><th>EMISSIONS</th></tr></thead><tbody>{state.entries.filter((entry) => entry.period === state.reportingPeriod).slice(-4).reverse().map((entry) => <tr key={entry.id}><td><b>{entry.activity}</b><small>{entry.category}</small></td><td><span className="scope-chip">{entry.scope}</span><small>{entry.methodName}</small></td><td>{entry.period}</td><td><b>{formatNumber(entry.resultKg / 1000, 3)} tCO₂e</b></td></tr>)}</tbody></table></div> : <div className="table-empty">No activity data has been calculated yet.</div>}</section><section className="panel next-panel"><span className="panel-kicker">A GOOD NEXT STEP</span><div className="next-illustration">↗</div><h2>Build your data foundation.</h2><p>Add your industrial activities and approved emission factors before calculating.</p><button className="button button-outline button-small" onClick={() => onNavigate("activities")}>Review your setup <span>→</span></button></section></div>
    <div className="local-notice"><b>Local product preview</b><span>Workspace data stays in this browser. Authentication, secure file storage, payments, and external services are not connected.</span></div>
  </>;
}

function MetricCard({ label, value, unit, note, main = false }: { label: string; value: string; unit: string; note: string; main?: boolean }) {
  return <article className={main ? "metric-card metric-primary" : "metric-card"}><div className="metric-label">{label}<span>↗</span></div><div className="metric-value">{value}<small>{unit}</small></div><div className="metric-note"><i />{note}</div></article>;
}

function CompanyPage({ state, onSave, onNotify, role }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void; role: Role }) {
  const [name, setName] = useState(state.companyName);
  const [country, setCountry] = useState(state.companyCountry);
  const [industry, setIndustry] = useState(state.companyIndustry);
  const [email, setEmail] = useState(state.companyEmail);
  const [size, setSize] = useState(state.companySize);
  const [period, setPeriod] = useState(state.reportingPeriod);
  return <><PageHeader kicker={role === "admin" ? "COMPANY MANAGEMENT · PREVIEW" : "COMPANY PROFILE"} title={role === "admin" ? "Companies" : "Your company"} description="Manage the company details connected to this local workspace." />
    <div className="form-panel panel"><div className="panel-head"><div><span className="panel-kicker">GENERAL INFORMATION</span><h2>Company details</h2></div><span className="soft-chip">Local workspace</span></div><form className="form-grid" onSubmit={(event) => { event.preventDefault(); onSave({ ...state, companyName: name.trim() || state.companyName, companyCountry: country, companyIndustry: industry.trim(), companyEmail: email.trim(), companySize: size, reportingPeriod: period.trim() || "2026" }); onNotify("Company profile saved in this browser."); }}><label>Company name<input value={name} onChange={(event) => setName(event.target.value)} required /></label><label>Country<select value={country} onChange={(event) => setCountry(event.target.value)}><option>Tunisia</option><option>Other</option></select></label><label>Industry<input value={industry} onChange={(event) => setIndustry(event.target.value)} placeholder="e.g. Food manufacturing" /></label><label>Company email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="contact@company.tn" /></label><label>Company size<select value={size} onChange={(event) => setSize(event.target.value)}><option value="">Select company size</option><option>1–10 employees</option><option>11–50 employees</option><option>51–250 employees</option><option>251+ employees</option></select></label><label>Reporting period<input value={period} onChange={(event) => setPeriod(event.target.value)} /></label><div className="form-footer"><span>Company details are stored locally in this preview.</span><button className="button button-dark" type="submit">Save company details <span>↗</span></button></div></form></div>
    <div className="two-panels"><section className="panel"><span className="panel-kicker">ASSESSMENT BOUNDARY</span><h2>Define what’s included.</h2><p className="muted-copy">Record the facilities, operations, and organizational boundaries included in your assessment. Confirm these with your expert before final reporting.</p><button className="button button-outline button-small" onClick={() => onNotify("Boundary editor is not connected in this local preview.")}>Add boundary note <span>＋</span></button></section><section className="panel"><span className="panel-kicker">REPORTING PERIODS</span><h2>Keep each year distinct.</h2><p className="muted-copy">Historical comparisons are not available until you have validated assessments for multiple reporting periods.</p><span className="soft-chip">Current period · {state.reportingPeriod}</span></section></div>
  </>;
}

function ActivitiesPage({ state, onSave, onNotify }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void }) {
  const [activity, setActivity] = useState("");
  function addActivity(event: FormEvent) {
    event.preventDefault();
    const value = activity.trim();
    if (!value || state.activities.includes(value)) return;
    onSave({ ...state, activities: [...state.activities, value] });
    setActivity("");
    onNotify("Industrial activity added.");
  }
  return <><PageHeader kicker="COMPANY SETUP" title="Industrial activities" description="Create clear activity labels so data and emissions can be reviewed at the right level." action={<span className="soft-chip">{state.activities.length} activities</span>} />
    <section className="panel"><div className="panel-head"><div><span className="panel-kicker">YOUR ACTIVITIES</span><h2>Organize by how work gets done.</h2></div></div><div className="activity-list">{state.activities.map((item, index) => <div className="activity-row" key={item}><span className="activity-symbol">{String(index + 1).padStart(2, "0")}</span><span><b>{item}</b><small>{state.entries.filter((entry) => entry.activity === item).length} linked calculation records</small></span>{item !== "General operations" && <button className="remove-button" onClick={() => { if (state.entries.some((entry) => entry.activity === item)) { onNotify("This activity has linked records and cannot be removed."); return; } onSave({ ...state, activities: state.activities.filter((value) => value !== item) }); onNotify("Activity removed."); }}>Remove</button>}</div>)}</div><form className="inline-form" onSubmit={addActivity}><label htmlFor="activity-name">Add an industrial activity</label><div><input id="activity-name" value={activity} onChange={(event) => setActivity(event.target.value)} placeholder="e.g. Metal finishing" required /><button className="button button-dark" type="submit">Add activity <span>＋</span></button></div></form></section>
    <div className="local-notice"><b>Assessment boundary matters</b><span>Activity names help organize records; they do not automatically determine Scope 3 category or organizational boundary.</span></div>
  </>;
}

function CalculatorPage({ state, activeFactors, onSave, onNotify }: { state: AppState; activeFactors: Factor[]; onSave: (state: AppState) => void; onNotify: (message: string) => void }) {
  const [scope, setScope] = useState<Scope>("Scope 1");
  const [category, setCategory] = useState(scopeCategories["Scope 1"][0]);
  const [methodId, setMethodId] = useState<FactorMethod>(methodsFor("Scope 1", scopeCategories["Scope 1"][0])[0].id);
  const [factorId, setFactorId] = useState("");
  const [activity, setActivity] = useState(state.activities[0] ?? "");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [period, setPeriod] = useState(state.reportingPeriod);
  const [scope3BoundaryConfirmed, setScope3BoundaryConfirmed] = useState(false);
  const methods = methodsFor(scope, category);
  const selectedMethod = methods.find((method) => method.id === methodId) ?? methods[0];
  const available = activeFactors.filter((factor) => factor.scope === scope && factor.category === category && factor.methodId === methodId);
  const selectedFactor = available.find((factor) => factor.id === factorId);
  const previewQuantity = Number(quantity);
  const canPreviewResult = Boolean(selectedFactor && Number.isFinite(previewQuantity) && previewQuantity > 0 && unit.trim() === selectedFactor.unit.trim());
  function changeScope(next: Scope) {
    const nextCategory = scopeCategories[next][0];
    setScope(next);
    setCategory(nextCategory);
    setMethodId(methodsFor(next, nextCategory)[0].id);
    setFactorId("");
    setScope3BoundaryConfirmed(false);
  }
  function changeCategory(next: string) {
    setCategory(next);
    setMethodId(methodsFor(scope, next)[0].id);
    setFactorId("");
    setScope3BoundaryConfirmed(false);
  }
  function addCalculation(event: FormEvent) {
    event.preventDefault();
    const amount = Number(quantity);
    if (!selectedMethod) { onNotify("No documented method is available for this scope and category."); return; }
    if (!selectedFactor) { onNotify("Choose an admin-reviewed factor matching this scope, category, method, and activity unit."); return; }
    if (scope === "Scope 3" && !scope3BoundaryConfirmed) {
      onNotify("Confirm that this Scope 3 category is relevant to your reporting boundary before calculating.");
      return;
    }
    let result: ReturnType<typeof calculateEmissions>;
    try {
      result = calculateEmissions({
        scope, category, methodId, quantity: amount, unit,
        factor: selectedFactor,
      });
    } catch (error) {
      onNotify(error instanceof Error ? error.message : "The calculation could not be validated.");
      return;
    }
    const entry: Entry = {
      id: crypto.randomUUID(), activity, scope, category, quantity: amount, unit: unit.trim(),
      methodId: selectedMethod.id, methodName: selectedMethod.name, formula: result.formula,
      standard: selectedMethod.standard, guidanceUrl: selectedMethod.guidanceUrl,
      factorId: selectedFactor.id, factorName: selectedFactor.name, factorValue: selectedFactor.value,
      factorUnit: selectedFactor.unit, factorSource: `${selectedFactor.source} · ${selectedFactor.reference}`,
      factorSourceUrl: selectedFactor.sourceUrl, factorReferenceYear: selectedFactor.referenceYear, factorRegion: selectedFactor.region,
      factorVersion: selectedFactor.version, resultKg: result.resultKg,
      period: period.trim(), calculatedAt: new Date().toISOString(),
    };
    onSave({ ...state, entries: [...state.entries, entry], assessment: state.assessment === "validated" ? "draft" : state.assessment });
    setQuantity("");
    onNotify("Calculation saved with its method, standard reference, factor evidence, and version.");
  }
  return <><PageHeader kicker="GHG PROTOCOL / ISO-ALIGNED ACCOUNTING WORKFLOW" title="Carbon calculator" description="Use a documented category-specific method and an admin-reviewed factor with source, region, year, and matching units. CarboSense does not invent or independently verify factors." />
    {activeFactors.length === 0 && <div className="callout callout-warm"><b>No evidence-complete factors are available.</b><span>Calculations remain disabled until an admin records a category- and method-specific factor, its unit, region, reference year, version, and secure source URL, then reviews that evidence.</span></div>}
    <div className="calculator-layout"><form className="panel calculator-form" onSubmit={addCalculation}><div className="panel-head"><div><span className="panel-kicker">NEW CALCULATION</span><h2>Enter activity data</h2></div><span className="step-badge">01 / 02</span></div>
      <label>Reporting scope<select value={scope} onChange={(event) => changeScope(event.target.value as Scope)}><option>Scope 1</option><option>Scope 2</option><option>Scope 3</option></select></label>
      <label>Accounting category<select value={category} onChange={(event) => changeCategory(event.target.value)}>{scopeCategories[scope].map((item) => <option key={item}>{item}</option>)}</select></label>
      {methods.length > 1 && <><label>Scope 2 accounting method<select value={methodId} onChange={(event) => { setMethodId(event.target.value as FactorMethod); setFactorId(""); }}>{methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></label><div className="method-warning">Location-based and market-based electricity results are alternative Scope 2 views. They are stored separately and must not be added together. Applicable reporting may require disclosing both.</div></>}
      {scope === "Scope 2" && category === "Purchased heating" && <div className="method-warning">Fuel burned in a company-owned boiler is generally Scope 1 stationary combustion, not purchased heating in Scope 2.</div>}
      <label>Industrial activity<select value={activity} onChange={(event) => setActivity(event.target.value)}>{state.activities.map((item) => <option key={item}>{item}</option>)}</select></label>
      <div className="field-pair"><label>Activity quantity<input type="number" min="0" step="any" value={quantity} onChange={(event) => setQuantity(event.target.value)} required placeholder="e.g. 1200" /></label><label>Unit<input value={unit} onChange={(event) => setUnit(event.target.value)} required placeholder="Must match factor unit" /></label></div>
      {scope === "Scope 3" && <label className="boundary-confirm"><input type="checkbox" checked={scope3BoundaryConfirmed} onChange={(event) => setScope3BoundaryConfirmed(event.target.checked)} /><span>I have reviewed the organizational boundary and confirm this category is relevant. This selection does not automatically classify all purchases.</span></label>}
      <div className="field-pair"><label>Reporting period<input value={period} onChange={(event) => setPeriod(event.target.value)} required placeholder="e.g. 2026" /></label><label>Emission factor<select value={factorId} onChange={(event) => setFactorId(event.target.value)} required><option value="">Select reviewed factor</option>{available.map((factor) => <option key={factor.id} value={factor.id}>{factor.name} · {factor.value} kgCO₂e/{factor.unit}</option>)}</select></label></div>
      {selectedFactor && <div className="factor-preview"><span>FACTOR EVIDENCE · MANUALLY REVIEWED IN THIS PREVIEW</span><b>{selectedFactor.source} · {selectedFactor.reference}</b><small>{selectedFactor.region} · Reference year {selectedFactor.referenceYear} · Version {selectedFactor.version}</small><small>{formatNumber(selectedFactor.value, 5)} kgCO₂e per {selectedFactor.unit} · <a href={selectedFactor.sourceUrl} target="_blank" rel="noreferrer">Open factor source ↗</a></small></div>}
      <div className="formula-box"><span>{selectedMethod?.standard ?? "DOCUMENTED ACCOUNTING METHOD"}</span><b>{selectedMethod?.formula ?? "No supported method for this scope/category."}</b><small>{canPreviewResult && selectedFactor ? `${formatNumber(previewQuantity, 4)} ${unit.trim()} × ${formatNumber(selectedFactor.value, 5)} kgCO₂e/${selectedFactor.unit} = ${formatNumber(previewQuantity * selectedFactor.value, 4)} kgCO₂e` : selectedFactor && unit.trim() ? `No result preview: activity unit must exactly match “${selectedFactor.unit}”.` : selectedMethod?.factorRequirement}</small>{selectedMethod && <a href={selectedMethod.guidanceUrl} target="_blank" rel="noreferrer">Read methodology guidance ↗</a>}</div>
      <button className="button button-dark full-button" type="submit" disabled={!selectedMethod || !available.length || (scope === "Scope 3" && !scope3BoundaryConfirmed)}>Calculate and save <span>↗</span></button>
    </form>
    <aside className="panel method-card"><span className="panel-kicker">DETERMINISTIC & TRACEABLE</span><div className="method-stamp">∑</div><h2>Accounting rules, not guessed factors.</h2><p>Calculations apply a documented method to company-entered data and a factor that an administrator has manually reviewed. Every result retains a snapshot of method, source, region, reference year, and factor version.</p><div className="method-line"><b>01</b><span>GHG Protocol scope and category mapping</span></div><div className="method-line"><b>02</b><span>Exact unit matching; no silent conversions</span></div><div className="method-line"><b>03</b><span>Scope 2 electricity distinguishes location- and market-based methods</span></div><div className="method-line"><b>04</b><span>Scope 3 requires explicit boundary relevance confirmation</span></div><div className="method-warning">Factors must already express kgCO₂e per matching activity unit. Gas-specific aggregation, GWP selection, complex process methods, source authenticity checks, and ISO conformity assessment are not implemented. This preview is not an ISO certification.</div><div className="framework-links"><span>FRAMEWORK REFERENCES</span><a href="https://ghgprotocol.org/standards-guidance" target="_blank" rel="noreferrer">GHG Protocol standards and guidance ↗</a><a href="https://ghgprotocol.org/scope-2-guidance" target="_blank" rel="noreferrer">GHG Protocol Scope 2 Guidance ↗</a><a href="https://ghgprotocol.org/corporate-value-chain-scope-3-standard" target="_blank" rel="noreferrer">GHG Protocol Scope 3 Standard ↗</a><a href="https://www.iso.org/standard/66453.html" target="_blank" rel="noreferrer">ISO 14064-1:2018 standard page ↗</a></div></aside></div>
  </>;
}

function DocumentsPage({ state, onSave, onNotify }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void }) {
  const [category, setCategory] = useState("Electricity invoice");
  function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    const allowed = /\.(pdf|jpe?g|png|xlsx?|csv)$/i;
    const accepted = files.filter((file) => allowed.test(file.name));
    if (accepted.length !== files.length) onNotify("Some files were skipped. Upload PDF, JPG, PNG, XLSX, XLS, or CSV only.");
    if (accepted.length) {
      onSave({ ...state, documents: [...state.documents, ...accepted.map((file) => ({ id: crypto.randomUUID(), name: file.name, type: category, date: new Date().toISOString(), size: file.size }))] });
      onNotify(`${accepted.length} document record${accepted.length === 1 ? "" : "s"} added to this browser preview.`);
    }
    event.target.value = "";
  }
  return <><PageHeader kicker="SOURCE DOCUMENTS" title="Documents" description="Keep a register of supporting documents and connect them to reporting categories." action={<label className="button button-dark upload-button">Add documents <span>＋</span><input type="file" accept=".pdf,.jpg,.jpeg,.png,.xlsx,.xls,.csv" multiple onChange={handleUpload} /></label>} />
    <div className="callout callout-warm"><b>Private storage is not connected.</b><span>This preview records filenames and metadata only. File contents are not uploaded or retained; don't select confidential documents here.</span></div>
    <div className="document-toolbar panel"><div><span className="panel-kicker">DOCUMENT REGISTER</span><h2>{state.documents.length} documents</h2></div><label>Category for new files<select value={category} onChange={(event) => setCategory(event.target.value)}><option>Electricity invoice</option><option>Gas invoice</option><option>Fuel invoice</option><option>Transport documents</option><option>Waste management</option><option>Production records</option><option>Other industrial document</option></select></label></div>
    {state.documents.length ? <div className="panel document-list">{state.documents.map((doc) => <div className="document-row" key={doc.id}><span className="file-icon">{doc.name.toLowerCase().endsWith(".pdf") ? "PDF" : "FILE"}</span><span className="document-name"><b>{doc.name}</b><small>{doc.type} · {new Date(doc.date).toLocaleDateString()} · {(doc.size / 1024).toFixed(0)} KB</small></span><span className="soft-chip">Metadata only</span><button className="remove-button" onClick={() => { onSave({ ...state, documents: state.documents.filter((item) => item.id !== doc.id) }); onNotify("Document record removed."); }}>Remove</button></div>)}</div> : <div className="panel empty-state"><span className="empty-icon">▤</span><h2>Your document register is ready.</h2><p>When secure file storage is connected, source documents can be linked to extracted and reviewed activity data.</p></div>}
  </>;
}

function EmissionsPage({ state, totals, totalTonnes }: { state: AppState; totals: Record<Scope, number>; totalTonnes: number }) {
  const periodEntries = state.entries.filter((entry) => entry.period === state.reportingPeriod);
  const baselineEntries = periodEntries.filter((entry) => !(entry.scope === "Scope 2" && entry.category === "Purchased electricity" && entry.methodId === "scope2-market-based"));
  const scopeHasBaseline = (scope: Scope) => baselineEntries.some((entry) => entry.scope === scope);
  const marketBasedTotal = periodEntries.filter((entry) => entry.scope === "Scope 2" && entry.methodId === "scope2-market-based").reduce((sum, entry) => sum + entry.resultKg, 0) / 1000;
  return <><PageHeader kicker={`RECORDED DATA · ${state.reportingPeriod} · ALTERNATIVE SCOPE 2 METHODS SHOWN SEPARATELY`} title="Emissions data" description="Review calculated emissions by scope, category, and industrial activity. Location-based totals exclude the alternative market-based electricity view." /><div className="metrics-grid"><MetricCard label="Total emissions · location-based view" value={baselineEntries.length ? formatNumber(totalTonnes, 3) : "—"} unit="tCO₂e" note={`${baselineEntries.length} records in ${state.reportingPeriod}`} main /><MetricCard label="Scope 1 · Direct" value={scopeHasBaseline("Scope 1") ? formatNumber(totals["Scope 1"], 3) : "—"} unit="tCO₂e" note="Owned or controlled sources" /><MetricCard label="Scope 2 · Location-based" value={scopeHasBaseline("Scope 2") ? formatNumber(totals["Scope 2"], 3) : "—"} unit="tCO₂e" note={marketBasedTotal > 0 ? `Market-based alternative: ${formatNumber(marketBasedTotal, 3)} tCO₂e` : "Purchased energy"} /><MetricCard label="Scope 3 · Value chain" value={scopeHasBaseline("Scope 3") ? formatNumber(totals["Scope 3"], 3) : "—"} unit="tCO₂e" note="Other indirect emissions" /></div>
    {state.entries.length ? <div className="panel table-panel"><div className="panel-head"><div><span className="panel-kicker">FULL RECORD · METHOD AND FACTOR SNAPSHOT</span><h2>Calculation data</h2></div></div><div className="table-scroll"><table><thead><tr><th>ACTIVITY / CATEGORY</th><th>PERIOD</th><th>ACTIVITY DATA</th><th>METHOD / STANDARD</th><th>FACTOR PROVENANCE</th><th>RESULT</th></tr></thead><tbody>{state.entries.map((entry) => <tr key={entry.id}><td><b>{entry.activity}</b><small>{entry.scope} · {entry.category}</small></td><td>{entry.period}</td><td>{formatNumber(entry.quantity, 4)} {entry.unit}</td><td><b>{entry.methodName}</b><small>{entry.standard}</small>{entry.guidanceUrl && <a href={entry.guidanceUrl} target="_blank" rel="noreferrer">Guidance ↗</a>}</td><td><b>{entry.factorName}</b><small>{entry.factorSource} · v{entry.factorVersion}</small><small>{entry.factorRegion || "Region not recorded"} · {entry.factorReferenceYear || "Year not recorded"}</small>{entry.factorSourceUrl && <a href={entry.factorSourceUrl} target="_blank" rel="noreferrer">Factor source ↗</a>}</td><td><b>{formatNumber(entry.resultKg, 3)} kgCO₂e</b><small>{entry.formula}</small></td></tr>)}</tbody></table></div></div> : <div className="panel empty-state"><span className="empty-icon">⌁</span><h2>No calculated data yet.</h2><p>Results appear only after you select an admin-reviewed, source-documented factor that matches the activity method, category, and unit.</p></div>}
  </>;
}

function CalculationsPage({ state, onSave, onNotify, role }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void; role: Role }) {
  const stateLabel = { draft: "Draft", in_review: "In expert review", corrections: "Corrections requested", validated: "Validated" }[state.assessment];
  return <><PageHeader kicker={role === "expert" ? "ASSIGNED ASSESSMENT · PREVIEW" : "ASSESSMENT WORKFLOW"} title="Calculations & validation" description="Review saved calculations and move through an explicit assessment status workflow." action={<span className={`status-chip status-${state.assessment}`}>{stateLabel}</span>} />
    <div className="workflow-line">{["Company data", "Calculation", "Expert review", "Validated"].map((step, index) => <div className={["in_review", "corrections", "validated"].includes(state.assessment) && index < 3 || state.assessment === "validated" ? "workflow-step complete" : "workflow-step"} key={step}><span>{index + 1}</span><b>{step}</b></div>)}</div>
    <section className="panel table-panel"><div className="panel-head"><div><span className="panel-kicker">CALCULATION RECORDS</span><h2>{state.entries.length} records · {state.entries.reduce((sum, item) => sum + item.resultKg, 0) ? formatNumber(state.entries.reduce((sum, item) => sum + item.resultKg, 0) / 1000) : "—"} tCO₂e</h2></div><button className="text-button" onClick={() => onNotify("Calculation inputs are preserved with their factor versions.")}>ⓘ Traceability</button></div>
      {state.entries.length ? <div className="table-scroll"><table><thead><tr><th>ACTIVITY</th><th>SCOPE / CATEGORY</th><th>METHOD / STANDARD</th><th>FACTOR SNAPSHOT</th><th>RESULT / FORMULA</th><th>CALCULATED</th></tr></thead><tbody>{state.entries.map((entry) => <tr key={entry.id}><td><b>{entry.activity}</b><small>{formatNumber(entry.quantity, 4)} {entry.unit}</small></td><td>{entry.scope}<small>{entry.category}</small></td><td><b>{entry.methodName}</b><small>{entry.standard}</small>{entry.guidanceUrl && <a href={entry.guidanceUrl} target="_blank" rel="noreferrer">Guidance ↗</a>}</td><td><b>{entry.factorName}</b><small>{entry.factorSource} · v{entry.factorVersion}</small><small>{entry.factorRegion || "Region n/a"} · {entry.factorReferenceYear || "Year n/a"}</small>{entry.factorSourceUrl && <a href={entry.factorSourceUrl} target="_blank" rel="noreferrer">Source ↗</a>}</td><td><b>{formatNumber(entry.resultKg, 3)} kgCO₂e</b><small>{entry.formula}</small></td><td>{new Date(entry.calculatedAt).toLocaleDateString()}</td></tr>)}</tbody></table></div> : <div className="table-empty">No calculations are available. An administrator must first add and review a complete source-evidenced factor.</div>}
    </section>
    <section className="panel review-panel"><div><span className="panel-kicker">VALIDATION WORKFLOW</span><h2>{stateLabel}</h2><p>{state.expertNote || "Submit completed data for review when expert assistance is part of your assessment."}</p></div><div className="review-actions">{role === "company" && state.assessment !== "in_review" && <button className="button button-dark" disabled={!state.entries.length} onClick={() => { onSave({ ...state, assessment: "in_review", expertNote: "" }); onNotify("Assessment submitted for expert review."); }}>Submit for expert review <span>↗</span></button>}{role === "expert" && state.assessment === "in_review" && <><button className="button button-outline" onClick={() => { onSave({ ...state, assessment: "corrections", expertNote: "Please review the activity period and confirm supporting source documentation." }); onNotify("Corrections requested from the company."); }}>Request corrections</button><button className="button button-dark" onClick={() => { onSave({ ...state, assessment: "validated", expertNote: "Assessment reviewed and validated in this local product preview." }); onNotify("Assessment marked as validated."); }}>Validate assessment <span>✓</span></button></>}{role === "expert" && state.assessment !== "in_review" && <span className="muted-copy">An assessment must be submitted before expert actions are available.</span>}{role === "company" && state.assessment === "in_review" && <span className="soft-chip">Awaiting expert review</span>}</div></section>
    <div className="local-notice"><b>Preview role controls are not access controls</b><span>Role switching is for interface exploration only. Real expert assignment, identity, authorization, and audit storage require a secured backend.</span></div>
  </>;
}

function ReportsPage({ state, onNotify }: { state: AppState; onNotify: (message: string) => void }) {
  const canRelease = state.assessment === "validated";
  function downloadCsv() {
    if (!canRelease) { onNotify("Reports are unavailable until the assessment is expert validated."); return; }
    const rows = [["Activity", "Scope", "Category", "Method", "Standard", "Formula", "Quantity", "Unit", "Factor", "Factor value", "Factor unit", "Factor source", "Factor URL", "Region", "Reference year", "Factor version", "Period", "kgCO2e"], ...state.entries.map((entry) => [entry.activity, entry.scope, entry.category, entry.methodName ?? "", entry.standard ?? "", entry.formula ?? "", String(entry.quantity), entry.unit, entry.factorName, String(entry.factorValue), entry.factorUnit, entry.factorSource, entry.factorSourceUrl ?? "", entry.factorRegion ?? "", entry.factorReferenceYear ?? "", entry.factorVersion, entry.period, String(entry.resultKg)])];
    const csv = rows.map((row) => row.map((field) => `"${field.replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = "carbosense-assessment-data.csv"; link.click(); URL.revokeObjectURL(url);
    onNotify("Calculation data CSV downloaded.");
  }
  return <><PageHeader kicker="ASSESSMENT OUTPUTS" title="Reports" description="Final assessment outputs stay unavailable until expert validation is complete." />
    <div className="report-feature panel"><div className="report-cover"><span>CARBOSENSE</span><div className="report-cover-mark">C.</div><small>CARBON FOOTPRINT<br />ASSESSMENT</small><i>2026</i></div><div className="report-info"><span className="panel-kicker">FINAL ASSESSMENT REPORT</span><h2>{canRelease ? "Your assessment is validated." : "A report is not ready yet."}</h2><p>{canRelease ? "Your calculations have passed the local preview validation workflow. Export the underlying calculation data for review." : "Complete your data and, where required, receive expert approval before releasing a final report."}</p><div className="report-meta"><span>Assessment status <b>{canRelease ? "Expert validated" : state.assessment.replace("_", " ")}</b></span><span>Calculation records <b>{state.entries.length}</b></span></div><button className="button button-dark" onClick={downloadCsv} disabled={!canRelease}>Download calculation data · CSV <span>↓</span></button><small>CSV data export only. Professionally designed PDF and Excel reports are not connected in this preview.</small></div></div>
  </>;
}

function ExpertPage({ state, onSave, onNotify }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void }) {
  const pending = state.assessment === "in_review";
  return <><PageHeader kicker="EXPERT WORKSPACE · ASSIGNMENTS" title="Review with confidence." description="See the company assessment submitted for this local workflow preview." action={<span className={`status-chip status-${state.assessment}`}>{pending ? "1 assessment to review" : "No pending reviews"}</span>} />
    <div className="metrics-grid expert-metrics"><MetricCard label="Assigned companies" value="1" unit="company" note="Preview assignment" main /><MetricCard label="Pending review" value={pending ? "1" : "0"} unit="assessment" note={pending ? "Awaiting your review" : "No pending items"} /><MetricCard label="Calculation records" value={String(state.entries.length)} unit="records" note="Traceable activity inputs" /><MetricCard label="Validation status" value={state.assessment === "validated" ? "Done" : "—"} unit="" note={state.assessment === "validated" ? "Assessment approved" : "Not yet validated"} /></div>
    <section className="panel"><div className="panel-head"><div><span className="panel-kicker">ASSIGNED ASSESSMENT</span><h2>{state.companyName}</h2></div><span className={`status-chip status-${state.assessment}`}>{state.assessment.replace("_", " ")}</span></div><div className="expert-summary"><div><small>REPORTING PERIOD</small><b>2026</b></div><div><small>ACTIVITY RECORDS</small><b>{state.entries.length}</b></div><div><small>DOCUMENT METADATA</small><b>{state.documents.length}</b></div><div><small>ASSESSMENT STATUS</small><b>{state.assessment.replace("_", " ")}</b></div></div>{state.expertNote && <div className="expert-note"><b>Review note</b><p>{state.expertNote}</p></div>}<div className="review-actions">{pending ? <><button className="button button-outline" onClick={() => { onSave({ ...state, assessment: "corrections", expertNote: "Please review the activity period and confirm supporting source documentation." }); onNotify("Corrections requested from the company."); }}>Request corrections</button><button className="button button-dark" onClick={() => { onSave({ ...state, assessment: "validated", expertNote: "Assessment reviewed and validated in this local product preview." }); onNotify("Assessment validated."); }}>Validate assessment <span>✓</span></button></> : <span className="muted-copy">Switch to the Company preview role and submit an assessment to enable expert review.</span>}</div></section>
    <div className="callout callout-warm"><b>Expert access is simulated.</b><span>Production assignment checks, company isolation, correction permissions, and audit events require backend authorization.</span></div>
  </>;
}

function GoalsPage() {
  return <><PageHeader kicker="DECARBONIZATION · ACTION, NOT ASSUMPTION" title="Turn insight into action." description="Build reduction goals from validated baselines and actions your team can influence." /><div className="callout callout-warm"><b>No baseline or reduction target has been generated.</b><span>CarboSense should not promise savings or set targets without validated company data, a defined boundary, and reviewed assumptions.</span></div><div className="two-panels"><section className="panel"><span className="panel-kicker">GOAL SETUP</span><div className="goal-icon">↗</div><h2>Start with a validated baseline.</h2><p className="muted-copy">Once an assessment is validated, your team can define a target year, baseline emissions, and the operational actions to track.</p><button className="button button-outline button-small" disabled>Set a reduction objective <span>＋</span></button></section><section className="panel"><span className="panel-kicker">CONTEXT MATTERS</span><h2>Track progress you can explain.</h2><div className="method-line"><b>01</b><span>Keep company targets distinct from national climate goals</span></div><div className="method-line"><b>02</b><span>Compare reporting periods with matching boundaries</span></div><div className="method-line"><b>03</b><span>Record actions and assumptions behind each target</span></div></section></div></>;
}

function PurchasesPage({ state, onSave, onNotify }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void }) {
  return <><PageHeader kicker="PAY-PER-SERVICE · NO MANDATORY SUBSCRIPTION" title="Choose the support you need." description="Explore individual modules and bundled support. Prices and secure checkout are not configured in this preview." action={<span className="soft-chip">Pricing on request</span>} /><ServiceCards state={state} onSave={onSave} onNotify={onNotify} /><section className="panel purchase-history"><span className="panel-kicker">PURCHASE & INQUIRY HISTORY</span><h2>Your requests</h2>{state.inquiries.length ? state.inquiries.map((item, index) => <div className="inquiry-row" key={`${item}-${index}`}><b>{item}</b><span>Inquiry saved locally · awaiting follow-up</span></div>) : <p className="muted-copy">No service inquiries yet.</p>}</section></>;
}

function ServiceCards({ state, onSave, onNotify }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void }) {
  return <div className="service-cards">{state.services.map((service, index) => <article className="panel service-card" key={service.id}><div className="service-number">0{index + 1}</div><h2>{service.name}</h2><p>{service.detail}</p><div className="service-price">Pricing on request</div><button className="button button-outline button-small" onClick={() => { if (state.inquiries.includes(service.name)) { onNotify("You already have an inquiry for this service."); return; } onSave({ ...state, inquiries: [...state.inquiries, service.name] }); onNotify("Service inquiry added locally. No payment was taken."); }}>Request information <span>↗</span></button></article>)}</div>;
}

function ServicesPage({ state, onSave, onNotify, admin }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void; admin: boolean }) {
  const [name, setName] = useState("");
  const [detail, setDetail] = useState("");
  function add(event: FormEvent) {
    event.preventDefault();
    const serviceName = name.trim();
    if (!serviceName) return;
    onSave({ ...state, services: [...state.services, { id: crypto.randomUUID(), name: serviceName, detail: detail.trim() || "Service details to be confirmed." }] });
    setName(""); setDetail("");
    onNotify("Service added to the local catalogue.");
  }
  return <><PageHeader kicker={admin ? "ADMIN · CATALOGUE PREVIEW" : "CARBOSENSE SERVICES"} title={admin ? "Services & pricing" : "Services"} description="Manage service catalogue entries. Prices and payment verification are not configured in this preview." />
    {admin && <form className="panel inline-form service-admin-form" onSubmit={add}><span className="panel-kicker">ADD A SERVICE</span><div className="field-pair"><label>Service name<input value={name} onChange={(event) => setName(event.target.value)} required placeholder="e.g. Purchased steam analysis" /></label><label>Description<input value={detail} onChange={(event) => setDetail(event.target.value)} placeholder="Service scope and inclusions" /></label></div><button className="button button-dark" type="submit">Add service <span>＋</span></button></form>}
    <ServiceCards state={state} onSave={onSave} onNotify={onNotify} /><div className="local-notice"><b>No payment provider configured</b><span>Service inquiries are saved only in local browser state. No payment is accepted and paid entitlements are never granted.</span></div>
  </>;
}

function AcademyPage({ onNotify, publicView = false }: { onNotify: (message: string) => void; publicView?: boolean }) {
  const courses = [
    ["FREE · INTRODUCTION", "Introduction to carbon footprint", "Understand the language of greenhouse gas accounting and why good boundaries matter."],
    ["FREE · FUNDAMENTALS", "Scope 1, 2 & 3 explained", "A practical introduction to direct emissions, purchased energy, and value-chain emissions."],
    ["FREE · INDUSTRY", "Getting started with decarbonization", "Explore the data and operational questions behind a more informed climate plan."],
    ["ADVANCED · COMING SOON", "GHG Protocol in practice", "A deeper learning pathway for teams applying organizational accounting principles."],
  ];
  return <><PageHeader kicker="LEARN AT YOUR OWN PACE" title="Build carbon confidence." description="Explore foundational concepts for industrial teams. Course video, assessments, certification, and paid enrolment are not connected in this preview." action={<span className="soft-chip">Introductory learning</span>} /><div className="course-grid">{courses.map(([tag, title, description], index) => <article className="panel course-card" key={title}><div className={`course-art course-art-${index + 1}`}><span>{String(index + 1).padStart(2, "0")}</span><b>{index === 0 ? "C" : index === 1 ? "↗" : index === 2 ? "⌁" : "∑"}</b></div><div className="course-content"><span className="panel-kicker">{tag}</span><h2>{title}</h2><p>{description}</p><button className="arrow-link" onClick={() => onNotify("Course content is not yet available in this preview.")}>{publicView ? "Explore course" : "Open course"} <span>↗</span></button></div></article>)}</div><div className="local-notice"><b>Learning completion is not accreditation</b><span>CarboSense course participation must never be represented as official ISO certification or professional accreditation.</span></div></>;
}

function NotificationsPage({ state }: { state: AppState }) {
  return <><PageHeader kicker="WORKSPACE ACTIVITY" title="Activity & notifications" description="A local preview of relevant workspace activity. Email delivery and in-app notification services are not connected." /><div className="panel notification-list">{state.inquiries.map((item, index) => <div className="notification-row" key={`${item}-${index}`}><span className="notification-symbol">◇</span><span><b>Service inquiry · {item}</b><small>Created in this browser preview. No payment taken.</small></span><time>Just now</time></div>)}{state.entries.slice(-4).reverse().map((entry) => <div className="notification-row" key={entry.id}><span className="notification-symbol">∑</span><span><b>Calculation saved · {entry.activity}</b><small>{entry.scope} · {entry.period} · {formatNumber(entry.resultKg, 2)} kgCO₂e</small></span><time>{new Date(entry.calculatedAt).toLocaleDateString()}</time></div>)}{!state.inquiries.length && !state.entries.length && <div className="empty-state"><span className="empty-icon">◌</span><h2>All quiet for now.</h2><p>Important company and assessment activity will appear here.</p></div>}</div></>;
}

function FactorsPage({ state, onSave, onNotify, role }: { state: AppState; onSave: (state: AppState) => void; onNotify: (message: string) => void; role: Role }) {
  const [name, setName] = useState("");
  const [scope, setScope] = useState<Scope>("Scope 1");
  const [category, setCategory] = useState(scopeCategories["Scope 1"][0]);
  const [methodId, setMethodId] = useState<FactorMethod>(methodsFor("Scope 1", scopeCategories["Scope 1"][0])[0].id);
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState("");
  const [source, setSource] = useState("");
  const [reference, setReference] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [referenceYear, setReferenceYear] = useState("");
  const [region, setRegion] = useState("");
  const [version, setVersion] = useState("1.0");
  const methods = methodsFor(scope, category);
  const selectedMethod = methods.find((method) => method.id === methodId) ?? methods[0];
  function addFactor(event: FormEvent) {
    event.preventDefault();
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0 || !source.trim() || !reference.trim() || !unit.trim() || !sourceUrl.trim() || !referenceYear.trim() || !region.trim()) {
      onNotify("Enter a non-negative factor and complete its source, HTTPS URL, region, reference year, version, and unit.");
      return;
    }
    let parsedSourceUrl: URL;
    try {
      parsedSourceUrl = new URL(sourceUrl.trim());
    } catch {
      onNotify("Enter a valid HTTPS URL for the factor source.");
      return;
    }
    if (parsedSourceUrl.protocol !== "https:") {
      onNotify("Factor sources must use HTTPS.");
      return;
    }
    onSave({ ...state, factors: [...state.factors, {
      id: crypto.randomUUID(), name: name.trim(), scope, category, methodId: selectedMethod.id,
      value: amount, unit: unit.trim(), source: source.trim(), reference: reference.trim(),
      sourceUrl: parsedSourceUrl.href, referenceYear: referenceYear.trim(), region: region.trim(),
      version: version.trim() || "1.0", approved: false,
    }] });
    setName(""); setValue(""); setUnit(""); setSource(""); setReference(""); setSourceUrl(""); setReferenceYear(""); setRegion("");
    onNotify("Factor saved as a draft. A human admin must review the source evidence before it can be used.");
  }
  return <><PageHeader kicker="METHODOLOGY CONTROL" title="Emission factors" description="Every factor needs a documented scope, category, method, unit, region, reference year, version, and source evidence. Review is a manual admin attestation in this preview." action={<span className="soft-chip">{state.factors.length} factors · {state.factors.filter((factor) => factor.approved).length} reviewed</span>} />
    {role === "admin" ? <form className="panel factor-form" onSubmit={addFactor}><div className="panel-head"><div><span className="panel-kicker">ADD FACTOR · DEFAULT STATUS: DRAFT</span><h2>Document the method and source.</h2></div></div><div className="form-grid">
      <label>Factor name<input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Factor dataset or calculation name" /></label>
      <label>Scope<select value={scope} onChange={(event) => { const next = event.target.value as Scope; const nextCategory = scopeCategories[next][0]; setScope(next); setCategory(nextCategory); setMethodId(methodsFor(next, nextCategory)[0].id); }}><option>Scope 1</option><option>Scope 2</option><option>Scope 3</option></select></label>
      <label>GHG Protocol category<select value={category} onChange={(event) => { const next = event.target.value; setCategory(next); setMethodId(methodsFor(scope, next)[0].id); }}>{scopeCategories[scope].map((item) => <option key={item}>{item}</option>)}</select></label>
      {methods.length > 1 && <label>Accounting method<select value={methodId} onChange={(event) => setMethodId(event.target.value as FactorMethod)}>{methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></label>}
      <label>Value · kgCO₂e per activity unit<input type="number" min="0" step="any" value={value} onChange={(event) => setValue(event.target.value)} required placeholder="Enter a source-backed factor" /></label>
      <label>Activity unit<input value={unit} onChange={(event) => setUnit(event.target.value)} required placeholder="Exact unit used in activity data" /></label>
      <label>Source organization<input value={source} onChange={(event) => setSource(event.target.value)} required placeholder="Source publisher" /></label>
      <label>Source document / table reference<input value={reference} onChange={(event) => setReference(event.target.value)} required placeholder="Document name, table, or dataset" /></label>
      <label>Secure source URL<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} required placeholder="https://…" /></label>
      <label>Geographic region<input value={region} onChange={(event) => setRegion(event.target.value)} required placeholder="e.g. Tunisia / specified grid" /></label>
      <label>Factor reference year<input value={referenceYear} onChange={(event) => setReferenceYear(event.target.value)} required placeholder="Year represented by the factor" /></label>
      <label>Factor version<input value={version} onChange={(event) => setVersion(event.target.value)} required /></label>
      {selectedMethod && <div className="factor-method-note"><b>{selectedMethod.standard} · {selectedMethod.name}</b><span>{selectedMethod.factorRequirement}</span><a href={selectedMethod.guidanceUrl} target="_blank" rel="noreferrer">Open method guidance ↗</a></div>}
      <div className="form-footer"><span>Admin review is a local attestation; source authenticity is not automatically checked.</span><button className="button button-dark" type="submit">Save as draft <span>＋</span></button></div>
    </div></form> : <div className="callout callout-warm"><b>Factor management requires administrator permissions.</b><span>Use the role preview control to explore the local admin interface. This is not a security boundary.</span></div>}
    <section className="panel factor-list"><div className="panel-head"><div><span className="panel-kicker">FACTOR REGISTER</span><h2>Admin-reviewed & draft factors</h2></div></div>{state.factors.length ? state.factors.map((factor) => <div className="factor-row" key={factor.id}><div className="factor-value">{formatNumber(factor.value, 5)}<small>kgCO₂e/{factor.unit}</small></div><div className="factor-info"><b>{factor.name}</b><small>{factor.scope} · {factor.category} · {methodsFor(factor.scope, factor.category).find((method) => method.id === factor.methodId)?.name ?? "Legacy method"} · v{factor.version}</small><small>{factor.region || "Region missing"} · {factor.referenceYear || "Reference year missing"} · {factor.source} · {factor.reference}</small>{factor.sourceUrl && <a href={factor.sourceUrl} target="_blank" rel="noreferrer">Source evidence ↗</a>}</div><span className={factor.approved ? "status-chip status-validated" : "status-chip status-draft"}>{factor.approved ? "Admin reviewed" : "Draft"}</span>{role === "admin" && <button className="text-button" onClick={() => { if (!factor.approved && (!factor.sourceUrl.startsWith("https://") || !factor.referenceYear || !factor.region || !factor.source || !factor.reference || !factor.version)) { onNotify("Factor is missing secure source evidence, region, reference year, or version; review is blocked."); return; } onSave({ ...state, factors: state.factors.map((item) => item.id === factor.id ? { ...item, approved: !item.approved } : item) }); onNotify(factor.approved ? "Factor review revoked." : "Factor marked admin-reviewed; source authenticity is not independently verified."); }}>{factor.approved ? "Revoke review" : "Mark reviewed"}</button>}</div>) : <div className="table-empty">No emission factors are loaded. CarboSense does not seed or invent emission factor values.</div>}</section>
    <div className="local-notice"><b>Rules and factors are different</b><span>GHG Protocol and ISO provide accounting frameworks; the applicable factor still needs a source, geography, year, unit, and documented suitability. Factors entered here are not independently authenticated.</span></div>
  </>;
}

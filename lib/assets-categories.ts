export type AssetCategory = {
  slug: string;
  title: string;
  subtitle: string;
  focus: string[];
};

export const ASSET_CATEGORIES: AssetCategory[] = [
  {
    slug: "vehicles",
    title: "Vehicles",
    subtitle: "Van, pickup and other vehicles for construction site and transportation.",
    focus: ["cijena", "registracija", "servis", "osiguranje"]
  },
  {
    slug: "tools",
    title: "Tools",
    subtitle: "Hand and power tools by team and location.",
    focus: ["cijena", "charge to the worker", "servis", "kvarovi"]
  },
  {
    slug: "materials",
    title: "Materials",
    subtitle: "Cement, reinforcement, dry construction and other consumables.",
    focus: ["cijena", "ulaz/izlaz", "amount", "stock status"]
  },
  {
    slug: "equipment",
    title: "Equipment and PPE",
    subtitle: "Protective equipment, signaling and additional equipment for the construction site.",
    focus: ["cijena", "ispravnost", "rok trajanja", "liabilities"]
  }
];

export const ASSET_CATEGORY_MAP = new Map(ASSET_CATEGORIES.map((item) => [item.slug, item]));
export const ASSET_CATEGORY_SLUGS = ASSET_CATEGORIES.map((item) => item.slug);

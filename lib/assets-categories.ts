export type AssetCategory = {
  slug: string;
  title: string;
  subtitle: string;
  focus: string[];
};

export const ASSET_CATEGORIES: AssetCategory[] = [
  {
    slug: "vehicles",
    title: "Vozila",
    subtitle: "Kombi, pickup i ostala vozila za gradilište i prijevoz.",
    focus: ["cijena", "registracija", "servis", "osiguranje"]
  },
  {
    slug: "tools",
    title: "Alati",
    subtitle: "Ručni i električni alati po ekipi i lokaciji.",
    focus: ["cijena", "zaduženje radniku", "servis", "kvarovi"]
  },
  {
    slug: "materials",
    title: "Materijali",
    subtitle: "Cement, armatura, suha gradnja i ostali potrošni materijal.",
    focus: ["cijena", "ulaz/izlaz", "količina", "stanje zalihe"]
  },
  {
    slug: "equipment",
    title: "Oprema i PPE",
    subtitle: "Zaštitna oprema, signalizacija i dodatna oprema za gradilište.",
    focus: ["cijena", "ispravnost", "rok trajanja", "zaduženja"]
  }
];

export const ASSET_CATEGORY_MAP = new Map(ASSET_CATEGORIES.map((item) => [item.slug, item]));
export const ASSET_CATEGORY_SLUGS = ASSET_CATEGORIES.map((item) => item.slug);

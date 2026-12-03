type VenueMenuNote = {
  label: "Martini Hour" | "Martini menu" | "Venue menu";
  details?: string;
  schedule?: string;
  menu: string;
};

export const venueMenusChecked = {
  dateTime: "2026-11-30",
  label: "November 30, 2026",
};

// Join by stable Tini Time Club venue ID, never rank or display name.
// These are first-party menu notes, independent of Golden Glass refreshes.
export const venueMenuNotes: Partial<Record<number, VenueMenuNote>> = {
  107: {
    label: "Martini Hour",
    schedule: "Weekdays, 5–6 p.m.",
    details: "The drinks menu lists an $18 Vesper and a $19 classic Martini.",
    menu: "https://www.bevelrestaurant.ca/menu",
  },
  17: {
    label: "Martini Hour",
    schedule: "Weekdays, 5–6 p.m.",
    details:
      "Traditional, Vesper, lychee and espresso Martinis are $13; Pornstar Martini is $15.",
    menu: "https://www.dovetailrestaurant.ca/martini-hour",
  },
  43: {
    label: "Martini menu",
    details:
      "The classic, Fifty Fifty and Dirty Martinis are each listed at $11.",
    menu: "https://juneoncambie.com/menu/",
  },
  87: {
    label: "Martini menu",
    details: "Botanist Bar at the hotel lists a $23 Orchard Martini.",
    menu: "https://www.botanistrestaurant.com/menus/",
  },
  67: {
    label: "Venue menu",
    menu: "https://www.giustivancouver.com/menu",
  },
  30: {
    label: "Martini menu",
    details: "The drinks menu lists a $16 Nitro Espresso Martini.",
    menu: "https://www.thegull.ca/menus",
  },
  156: {
    label: "Martini menu",
    details:
      "The regular drinks menu lists the $19 Il Brutto Martini and $18 Corso Espresso Martini.",
    menu: "https://www.barcorso.ca/menus",
  },
  29: {
    label: "Martini menu",
    details: "The regular cocktail menu lists a $98 Caviar Martini.",
    menu: "https://www.lobbyloungerawbar.com/menu/cocktails/",
  },
  89: {
    label: "Venue menu",
    details:
      "The Shipyards menu has separate afternoon and late-night happy-hour sections.",
    menu: "https://joeyrestaurants.com/menu/joey-shipyards",
  },
  39: {
    label: "Martini menu",
    details:
      "The drinks menu lists a Dry Martini and the house ¿Como? Martini.",
    menu: "https://www.comotaperia.com/pages/menu",
  },
  // Whistler
  136: {
    label: "Venue menu",
    menu: "https://www.braidwoodtavern.com/menus/",
  },
  138: {
    label: "Venue menu",
    details: "The lounge features a rotating cocktail on Fridays, 5–7 p.m.",
    menu: "https://www.menumodo.com/app.php/viewer/outlet/12312?lang=en&tags=h",
  },
  31: {
    label: "Venue menu",
    menu: "https://ilcaminetto.ca/drinks/",
  },
  // Previously verified offers stay available if these venues enter Golden Glass.
  158: {
    label: "Martini Hour",
    schedule: "Saturday and Sunday, 3–4:30 p.m.",
    details: "$9 Martini on the happy-hour menu.",
    menu: "https://www.chambar.com/menus/happyhour/",
  },
  50: {
    label: "Martini Hour",
    schedule: "Daily, 4–6 p.m.; all day Monday.",
    details: "$12 classic or espresso Martini; $16 premium classic Martini.",
    menu: "https://www.prophecybar.com/happy-hour",
  },
};

const checked = { dateTime: "2026-11-30", label: "November 30, 2026" };

const offers = [
  {
    venue: "Dovetail",
    neighbourhood: "Yaletown",
    address: "1079 Mainland St",
    when: "Monday to Friday, 5–6 p.m.",
    drinks: "$13 traditional, Vesper, lychee or espresso Martini; $15 Pornstar Martini",
    menu: "https://www.dovetailrestaurant.ca/martini-hour",
  },
  {
    venue: "The Bar at L’Abattoir",
    neighbourhood: "Gastown",
    address: "217 Carrall St",
    when: "Tuesday to Saturday, 5–6 p.m.; all evening Wednesday",
    drinks: "$10 gin or vodka Martini",
    note: "Bar only. Choose olive, onion or lemon twist.",
    menu: "https://www.labattoir.ca/the-bar-at-labattoir",
  },
  {
    venue: "Chambar",
    neighbourhood: "Crosstown",
    address: "568 Beatty St",
    when: "Saturday and Sunday, 3–4:30 p.m.",
    drinks: "$9 Martini",
    menu: "https://www.chambar.com/menus/happyhour/",
  },
  {
    venue: "Boulevard Kitchen & Oyster Bar",
    neighbourhood: "Downtown",
    address: "845 Burrard St",
    when: "Daily, 3–5 p.m.",
    drinks: "$11 Espresso Martini or $15 Vesper Glacé",
    menu: "https://boulevardvancouver.ca/happy-hour/",
  },
  {
    venue: "Prophecy",
    neighbourhood: "Downtown",
    address: "801 W Georgia St",
    when: "Daily, 4–6 p.m.; all day Monday",
    drinks: "$12 classic or espresso Martini; $16 premium classic Martini",
    menu: "https://www.prophecybar.com/happy-hour",
  },
];

export default function VancouverMartiniHours() {
  return (
    <section id="martini-hours" aria-labelledby="martini-hours-title" className="mt-12 scroll-mt-8 border-t border-emerald-950/15 pt-9">
      <h2 id="martini-hours-title" className="text-3xl font-black tracking-tight sm:text-4xl">
        Vancouver Martini Hours
      </h2>
      <p className="mt-3 max-w-2xl leading-7 text-emerald-950/80">
        Where to go for a Martini special, what to order, and when the offer runs.
        These are published menu offers, separate from Golden Glass member rankings.
      </p>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2">
        {offers.map((offer) => (
          <li key={offer.venue} className="flex flex-col rounded-lg border border-emerald-950/15 bg-white/55 p-5 sm:p-6">
            <p className="font-mono text-xs font-bold uppercase tracking-wide text-violet-700">
              {offer.neighbourhood}
            </p>
            <h3 className="mt-2 text-2xl font-black tracking-tight">{offer.venue}</h3>
            <p className="mt-1 text-sm text-emerald-950/80">{offer.address}</p>
            <p className="mt-4 font-bold">{offer.when}</p>
            <p className="mt-1 leading-7">{offer.drinks}</p>
            {offer.note ? <p className="mt-1 text-sm leading-6">{offer.note}</p> : null}
            <a className="mt-auto self-start pt-4 text-sm font-bold underline underline-offset-4" href={offer.menu}>
              Official menu<span className="sr-only"> for {offer.venue}</span>
            </a>
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-2xl text-sm leading-6 text-emerald-950/80">
        Official menus checked <time dateTime={checked.dateTime}>{checked.label}</time>.
        Prices are in CAD. Hours and offers can change, especially on holidays,
        so check the venue’s menu before going.
      </p>
    </section>
  );
}

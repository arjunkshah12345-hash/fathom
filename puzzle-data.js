import catalog from './training/catalog.json' with { type: 'json' }

export const tiers = ['Miss', 'Shallows', 'Too Clever', 'Reef', 'Twilight', 'Midnight', 'Abyssal']
export const depths = [0, 100, 150, 300, 600, 850, 1000]

// Each row groups answers at one editorial rarity. A pipe introduces an alias.
function puzzle(id, title, theme, groups) {
  const answers = groups.flatMap((group, index) =>
    group.split(';').filter(Boolean).map(entry => {
      const [answer, ...aliases] = entry.split('|')
      return { answer, aliases, tier: tiers[index + 1], depth: depths[index + 1] }
    })
  )
  return { id, title, theme, answers }
}

// Broad factual prompts: curated starters + Wikidata-backed membership for anything else.
function openPuzzle(id, title, theme, openCategory, groups, openDefaultTier = 'Reef') {
  return { ...puzzle(id, title, theme, groups), openCategory, openDefaultTier }
}

export const puzzles = [
  puzzle('equator', 'Name a country whose land the equator crosses.', 'Geography', [
    'Ecuador;Brazil', '', 'Colombia;Indonesia;Kenya', 'Uganda;Somalia;Gabon',
    'Republic of the Congo|Congo Brazzaville;Democratic Republic of the Congo|DR Congo|DRC|Congo Kinshasa',
    'São Tomé and Príncipe|Sao Tome',
  ]),
  puzzle('chessmen', 'Name a type of piece in standard chess.', 'Tabletop', [
    'King;Queen', '', 'Pawn', 'Rook|Castle', 'Knight|Horse', 'Bishop',
  ]),
  puzzle('orbital-neighbors', 'Name a moon of Mars or one of the four Galilean moons.', 'Space', [
    'Europa', '', 'Io', 'Ganymede;Callisto', 'Phobos', 'Deimos',
  ]),
  puzzle('canada', 'Name a Canadian province or territory.', 'Geography', [
    'Ontario;Quebec', '', 'British Columbia|BC;Alberta;Manitoba', 'Nova Scotia;Saskatchewan;Yukon|Yukon Territory',
    'New Brunswick;Prince Edward Island|PEI;Newfoundland and Labrador|NL;Northwest Territories|NWT', 'Nunavut',
  ]),
  puzzle('latin-symbols', 'Name an element whose symbol is just one letter.', 'Chemistry', [
    'Hydrogen|H;Oxygen|O;Carbon|C', '', 'Nitrogen|N;Sulfur|Sulphur|S;Phosphorus|P',
    'Potassium|K;Boron|B;Fluorine|F;Iodine|I', 'Vanadium|V;Uranium|U;Tungsten|W', 'Yttrium|Y',
  ]),
  puzzle('olympic-rings', 'Name a color used for a ring on the Olympic flag.', 'Sport', [
    'Blue', '', 'Red', 'Green', 'Yellow', 'Black',
  ]),
  puzzle('sets-of-teeth', 'Name an adult human tooth type.', 'Anatomy', [
    'Molar|Molars', '', 'Canine|Canines|Cuspid|Cuspids', '', 'Incisor|Incisors', 'Premolar|Premolars|Bicuspid|Bicuspids',
  ]),
  puzzle('island-states', 'Name one of the six states of Australia.', 'Geography', [
    'Queensland|QLD', 'Tasmania|TAS', 'Victoria|VIC;New South Wales|NSW', 'Western Australia|WA', '', 'South Australia|SA',
  ]),
  puzzle('strings', 'Name a standard open string on a six-string guitar, using its note name.', 'Music', [
    'E|high E|low E', '', 'A', 'D', 'G', 'B',
  ]),
  puzzle('greek-vowels', 'Name a vowel in the Greek alphabet.', 'Language', [
    'Alpha|α', 'Omega|ω', 'Epsilon|ε', 'Iota|ι;Omicron|ο', 'Eta|η', 'Upsilon|υ|Ypsilon',
  ]),
  puzzle('neighbors-of-germany', 'Name a country that shares a land border with Germany.', 'Geography', [
    'France;Poland', '', 'Austria;Switzerland;Netherlands|Holland', 'Belgium;Denmark', 'Czechia|Czech Republic', 'Luxembourg',
  ]),
  puzzle('track-decathlon', 'Name an event in the standard outdoor men’s decathlon.', 'Athletics', [
    '100 metres|100m|100 meter dash;Long jump', '', 'High jump;Shot put|Shotput;400 metres|400m',
    'Discus throw|Discus;Javelin throw|Javelin;Pole vault', '110 metres hurdles|110m hurdles|110 meter hurdles', '1500 metres|1500m',
  ]),
  puzzle('classical-orders', 'Name one of the five classical architectural orders.', 'Architecture', [
    'Doric', '', 'Ionic', 'Corinthian', 'Tuscan', 'Composite',
  ]),
  puzzle('hand-bones', 'Name one of the eight carpal bones of the wrist.', 'Anatomy', [
    'Scaphoid', '', 'Lunate', 'Hamate;Trapezium', 'Capitate;Trapezoid;Pisiform', 'Triquetrum|Triquetral',
  ]),
  puzzle('great-lakes', 'Name a North American Great Lake.', 'Geography', [
    'Superior|Lake Superior', '', 'Michigan|Lake Michigan', 'Erie|Lake Erie', 'Ontario|Lake Ontario', 'Huron|Lake Huron',
  ]),
  puzzle('time-keepers', 'Name an official SI base unit.', 'Measurement', [
    'Metre|Meter|m;Second|s', '', 'Kilogram|kg;Kelvin|K', 'Ampere|Amp|A', 'Mole|mol', 'Candela|cd',
  ]),
  puzzle('planets', 'Name a planet in our solar system with at least one natural moon.', 'Space', [
    'Earth;Mars', '', 'Jupiter', 'Saturn', 'Neptune', 'Uranus',
  ]),
  puzzle('keyboard-row', 'Name a letter on the home row of a US QWERTY keyboard.', 'Everyday design', [
    'A;S', '', 'D;F', 'J;K', 'L;G', 'H',
  ]),
  puzzle('south-america', 'Name a sovereign country on the South American mainland.', 'Geography', [
    'Brazil;Argentina', '', 'Peru;Colombia;Chile', 'Ecuador;Bolivia;Venezuela;Uruguay',
    'Paraguay;Guyana', 'Suriname|Surinam',
  ]),
  puzzle('metric-prefixes', 'Name an official SI prefix for a factor greater than one.', 'Measurement', [
    'Kilo;Mega', '', 'Giga;Tera', 'Hecto;Deca|Deka;Peta', 'Exa;Zetta;Yotta', 'Ronna;Quetta',
  ]),
  puzzle('zodiac', 'Name a constellation that gives its name to a sign of the Western zodiac.', 'Astronomy', [
    'Leo;Aries', '', 'Gemini;Taurus;Virgo;Cancer', 'Libra;Pisces;Aquarius',
    'Sagittarius;Scorpius|Scorpio', 'Capricornus|Capricorn',
  ]),
  puzzle('muses', 'Name one of the nine Muses in Greek mythology.', 'Mythology', [
    'Calliope|Kalliope', '', 'Clio|Kleio;Thalia|Thaleia', 'Erato;Urania|Ourania',
    'Melpomene;Terpsichore;Euterpe', 'Polyhymnia|Polymnia',
  ]),
  puzzle('clue', 'Name a suspect from the classic six-suspect game of Clue.', 'Tabletop', [
    'Colonel Mustard|Mustard;Miss Scarlet|Miss Scarlett|Scarlet|Scarlett', '', 'Professor Plum|Plum',
    'Mrs. Peacock|Peacock', 'Mr. Green|Green|Reverend Green', 'Mrs. White|White',
  ]),
  puzzle('shakespeare', 'Name one of the four lovers in A Midsummer Night’s Dream.', 'Theatre', [
    'Helena', '', 'Hermia', '', 'Lysander', 'Demetrius',
  ]),
  puzzle('italian-islands', 'Name one of Italy’s five regions with special autonomous status.', 'Geography', [
    'Sicily|Sicilia', '', 'Sardinia|Sardegna', 'Aosta Valley|Valle d’Aosta',
    'Trentino-Alto Adige|Trentino-South Tyrol|Trentino Alto Adige Südtirol', 'Friuli Venezia Giulia',
  ]),
  puzzle('boxing', 'Name one of the eight traditional men’s pro boxing weight divisions.', 'Sport', [
    'Heavyweight', '', 'Middleweight;Lightweight', 'Welterweight;Featherweight',
    'Light heavyweight;Flyweight', 'Bantamweight',
  ]),
  puzzle('us-states', 'Name one of the 50 US states.', 'Geography', [
    'California|CA;Texas|TX;New York|NY;Florida|FL', '',
    'Alaska|AK;Hawaii|HI;Washington|WA;Colorado|CO;Nevada|NV;Arizona|AZ;Ohio|OH;Georgia|GA',
    'Illinois|IL;Pennsylvania|PA;Massachusetts|MA;Michigan|MI;New Jersey|NJ;Louisiana|LA;Tennessee|TN;Virginia|VA;Oregon|OR;Alabama|AL;Utah|UT;Mississippi|MS;Kansas|KS',
    'Missouri|MO;Kentucky|KY;Minnesota|MN;Wisconsin|WI;Indiana|IN;Iowa|IA;Montana|MT;Idaho|ID;Oklahoma|OK;Arkansas|AR;North Carolina|NC;South Carolina|SC;North Dakota|ND;South Dakota|SD;Connecticut|CT;Maryland|MD;New Mexico|NM;Maine|ME',
    'Wyoming|WY;Nebraska|NE;Vermont|VT;Delaware|DE;New Hampshire|NH;Rhode Island|RI;West Virginia|WV',
  ]),
  {
    id: 'elements', title: 'Name a chemical element on the periodic table.', theme: 'Chemistry',
    answers: catalog.elements.map(({ name, aliases, tier }) => ({
      answer: name, aliases, tier, depth: depths[tiers.indexOf(tier)],
    })),
  },
  puzzle('woodwinds', 'Name an instrument in a standard classical wind quintet.', 'Music', [
    'Flute', '', 'Clarinet', 'Oboe', 'Bassoon', 'French horn|Horn',
  ]),
  openPuzzle('us-presidents', 'Name a president of the United States.', 'History',
    { type: 'positionHeld', office: 'Q11696' }, [
      'Barack Obama|Obama;George Washington|Washington;Abraham Lincoln|Lincoln|Abe Lincoln;Donald Trump|Trump',
      '',
      'Thomas Jefferson|Jefferson;John F. Kennedy|JFK|Kennedy;Ronald Reagan|Reagan;Bill Clinton|Clinton',
      'Theodore Roosevelt|Teddy Roosevelt|Teddy;Franklin D. Roosevelt|FDR;Jimmy Carter|Carter',
      'William Henry Harrison|Harrison;James Buchanan|Buchanan;Millard Fillmore|Fillmore',
      'Chester A. Arthur|Arthur',
    ]),
  openPuzzle('programming-languages', 'Name a programming language.', 'Computing',
    { type: 'instanceOf', root: 'Q9143' }, [
      'Python;JavaScript|JS;Java;C;C++|CPP',
      '',
      'TypeScript|TS;Ruby;Go|Golang;PHP;Swift',
      'Rust;Kotlin;Scala;Perl',
      'Haskell;Elixir;Clojure;Fortran',
      'COBOL|Cobol;Prolog;Ada',
    ]),
  openPuzzle('african-countries', 'Name a sovereign country in Africa.', 'Geography',
    {
      type: 'and',
      checks: [
        { type: 'instanceOf', root: 'Q3624078' },
        { type: 'claim', property: 'P30', value: 'Q15' },
      ],
    }, [
      'Nigeria;Egypt;South Africa', '',
      'Kenya;Ghana;Morocco;Ethiopia',
      'Tanzania;Uganda;Algeria;Senegal',
      'Rwanda;Botswana;Namibia;Zambia',
      'Lesotho|Kingdom of Lesotho;Eswatini|Swaziland',
    ]),
  openPuzzle('nobel-physics', 'Name a Nobel Prize laureate in Physics.', 'Science',
    { type: 'claim', property: 'P166', value: 'Q38104' }, [
      'Albert Einstein|Einstein;Marie Curie|Curie;Richard Feynman|Feynman',
      '',
      'Niels Bohr|Bohr;Werner Heisenberg|Heisenberg;Max Planck|Planck',
      'Enrico Fermi|Fermi;Erwin Schrödinger|Schrödinger|Schrodinger',
      'Paul Dirac|Dirac;Murray Gell-Mann|Gell-Mann',
      'Kip Thorne|Thorne',
    ]),
]

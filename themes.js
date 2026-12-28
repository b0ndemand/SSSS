const DEFAULT_THEMES = [
  {
    id: "year-that-passed",
    name: "Året der gik",
    categories: [
      {
        name: "Verdensnyheder",
        clues: [
          { value: 100, clue: "Hvilket parti fik flest stemmer ved folketingsvalget i Danmark i marts 2026?", answer: "Socialdemokratiet.", source: "https://lex.dk/folketingsvalg_2026" },
          { value: 200, clue: "Hvilket EU-land indførte euroen den 1. januar 2026?", answer: "Bulgarien.", source: "https://www.ecb.europa.eu/press/pr/date/2026/html/ecb.pr260101~c830245e42.en.html" },
          { value: 300, clue: "Hvilken venezuelansk præsident blev pågrebet under en amerikansk militæroperation i januar 2026?", answer: "Nicolás Maduro.", source: "https://www.cfr.org/articles/ten-most-significant-world-events-in-2026" },
          { value: 400, clue: "Hvilken sydafrikansk jurist modtog Nobels fredspris i 2026?", answer: "Navanethem 'Navi' Pillay.", source: "https://www.nobelprize.org/prizes/peace/2026/press-release/" },
          { value: 500, clue: "I hvilken by blev NATOs topmøde afholdt den 7.-8. juli 2026?", answer: "Ankara.", source: "https://www.nato.int/en/news-and-events/events/2026/07/overview---2026-nato-summit-in-ankara-" }
        ]
      },
      {
        name: "Videnskab",
        clues: [
          { value: 100, clue: "Hvad hed NASAs bemandede mission, som fløj rundt om Månen i april 2026?", answer: "Artemis II.", source: "https://www.nasa.gov/mission/artemis-ii/" },
          { value: 200, clue: "Hvad hed rumfartøjet, der transporterede de fire astronauter på Artemis II?", answer: "Orion.", source: "https://www.nasa.gov/mission/artemis-ii/" },
          { value: 300, clue: "Hvilket NASA-rumteleskop blev sendt op i 2026 for at undersøge mørk energi, mørkt stof og fjerne verdener?", answer: "Nancy Grace Roman-rumteleskopet.", source: "https://www.nasa.gov/news-release/nasas-golden-age-historic-2026-from-moon-to-mars/" },
          { value: 400, clue: "Hvilken planet er rumsonden Europa Clipper på vej mod, efter at den fløj forbi Jorden i december 2026?", answer: "Jupiter.", source: "https://science.nasa.gov/mission/europa-clipper/" },
          { value: 500, clue: "Hvad kaldes teknikken, der bruger lys til at styre nerveceller, og som blev hædret med Nobelprisen i medicin i 2026?", answer: "Optogenetik.", source: "https://www.nobelprize.org/all-nobel-prizes-2026/" }
        ]
      },
      {
        name: "Underholdning",
        clues: [
          { value: 100, clue: "Hvilken film vandt Oscar for bedste film i 2026?", answer: "One Battle After Another.", source: "https://www.aljazeera.com/news/2026/3/16/oscars-2026-full-list-of-winners" },
          { value: 200, clue: "Hvilken artist vandt Eurovision Song Contest 2026 med 'Bangaranga'?", answer: "DARA.", source: "https://www.eurovision.com/stories/dara-wins-the-eurovision-song-contest-2026-for-bulgaria/" },
          { value: 300, clue: "Hvilken artist vandt Grammy-prisen for årets album i 2026 med 'DeBÍ TiRAR MáS FOToS'?", answer: "Bad Bunny.", source: "https://www.grammy.com/awards/categories/album-of-the-year/2026/" },
          { value: 400, clue: "Hvilken skuespiller vandt Oscar for bedste mandlige hovedrolle i 2026 for filmen 'Sinners'?", answer: "Michael B. Jordan.", source: "https://www.aljazeera.com/news/2026/3/16/oscars-2026-full-list-of-winners" },
          { value: 500, clue: "Hvilken sang fra animationsfilmen 'KPop Demon Hunters' vandt Oscar for bedste originale sang i 2026?", answer: "Golden.", source: "https://www.billboard.com/lists/2026-oscar-winners-list/" }
        ]
      },
      {
        name: "Sport",
        clues: [
          { value: 100, clue: "Hvilket land vandt herrernes EM i håndbold i 2026 efter en finalesejr over Tyskland?", answer: "Danmark.", source: "https://ehfec.eurohandball.com/newspages/en/after-14-years-denmark-are-ehf-euro-champions-again/" },
          { value: 200, clue: "Hvilket land vandt herrernes VM i fodbold i 2026 efter en finale mod Argentina?", answer: "Spanien.", source: "https://inside.fifa.com/organisation/media-releases/spain-unprecedented-global-double-new-milestones-historic-world-cup-2026" },
          { value: 300, clue: "Hvilken cykelrytter vandt Tour de France 2026?", answer: "Tadej Pogačar.", source: "https://www.letour.fr/en/news/2026/van-der-poel-and-pogacar-illuminate-paris/1356643?stage=21&stageType=stage" },
          { value: 400, clue: "Hvilket amerikansk fodboldhold vandt Super Bowl LX i 2026 over New England Patriots?", answer: "Seattle Seahawks.", source: "https://www.espn.com/nfl/story/_/id/47822193/2026-super-bowl-lx-patriots-seahawks-live-highlights-results" },
          { value: 500, clue: "Hvilken dansk håndboldspiller blev både topscorer og turneringens mest værdifulde spiller ved herre-EM i 2026?", answer: "Mathias Gidsel.", source: "https://ehfec.eurohandball.com/newspages/en/after-14-years-denmark-are-ehf-euro-champions-again/" }
        ]
      },
      {
        name: "Teknologi",
        clues: [
          { value: 100, clue: "Hvilket firma præsenterede Galaxy S26-serien i februar 2026?", answer: "Samsung.", source: "https://news.samsung.com/global/galaxy-unpacked-2026-a-first-look-at-the-galaxy-s26-series-samsungs-most-intuitive-ai-phone-yet" },
          { value: 200, clue: "Hvilket firma lancerede AI-modellen Gemini 3.5 Flash ved sin udviklerkonference i 2026?", answer: "Google.", source: "https://blog.google/innovation-and-ai/technology/ai/google-io-2026-all-our-announcements/" },
          { value: 300, clue: "Hvad hed Apples første foldbare iPhone, som blev præsenteret i 2026?", answer: "iPhone Duo.", source: "https://www.apple.com/cm/newsroom/2026/09/apple-unveils-iphone-duo/" },
          { value: 400, clue: "Hvad hed den chip, som Apple præsenterede i iPhone 18 Pro i 2026?", answer: "A20 Pro.", source: "https://www.apple.com/newsroom/2026/09/apple-debuts-iphone-18-pro-and-iphone-18-pro-max/" },
          { value: 500, clue: "Hvad kaldte Samsung den indbyggede skærmfunktion på Galaxy S26 Ultra, som begrænser indsyn fra siden?", answer: "Privacy Display.", source: "https://news.samsung.com/global/galaxy-unpacked-2026-a-first-look-at-the-galaxy-s26-series-samsungs-most-intuitive-ai-phone-yet" }
        ]
      }
    ],
    finalClue: {
      clue: "En Guinness-historie fra 2026 beskrev et køretøj, der nåede 112,74 km/t. Hvilket stykke hollandsk fodtøj lignede det – så man kunne tage træskoene på i pitten?",
      answer: "En motoriseret træsko.",
      source: "https://www.guinnessworldrecords.com/news/2026/8/if-the-shoe-fits-drive-it-clog-shaped-car-breaks-speed-record-after-flying-over-70-mph"
    }
  }
];

const LEGACY_YEAR_CLUES = [
  [
    "Hvilken stor international organisation afholdt et globalt topmøde i år?",
    "Hvilket land afholdt et valg, som mange fulgte med i?",
    "Hvilken konflikt eller fredsaftale fyldte meget i årets internationale nyheder?",
    "Hvilken verdensleder var i nyhederne efter et historisk møde eller en vigtig udmelding?",
    "Hvilket område blev ramt af en større naturkatastrofe i år?"
  ],
  [
    "Hvilken planet eller rummission skabte overskrifter i år?",
    "Hvilket vigtigt medicinsk gennembrud blev annonceret i år?",
    "Hvilken klimarekord blev slået eller undersøgt i år?",
    "Hvilken slags ekstremt vejr ramte flere steder i år?",
    "Hvilken forsker eller forskergruppe modtog en stor pris?"
  ],
  [
    "Hvilken film vandt årets mest omtalte filmpris?",
    "Hvilken populær serie havde premiere eller vendte tilbage i år?",
    "Hvilken musiker eller gruppe tog på en stor verdensturné?",
    "Hvilken kendt person overraskede med en stor nyhed om sin karriere?",
    "Hvilken sang, hvilket album eller hvilken kunstner slog en streamingrekord?"
  ],
  [
    "Hvilket hold vandt årets største nationale mesterskab?",
    "Hvilken sportsstjerne satte en rekord eller vandt flere store titler?",
    "Hvilket land eller hvilken by var vært for en stor international turnering?",
    "Hvilket comeback, overraskende nederlag eller underdog-eventyr overraskede fans?",
    "Hvilken legendarisk sportsstjerne sagde farvel til karrieren i år?"
  ],
  [
    "Hvilket stort teknologifirma lancerede et produkt, der skabte overskrifter?",
    "Hvilken type kunstig intelligens blev en del af hverdagen?",
    "Hvilken social medieplatform skiftede ejer eller fik nyt navn?",
    "Hvilken stor nyhed om cybersikkerhed eller privatliv påvirkede brugerne?",
    "Hvilket gennembrud inden for chips, robotter, kvantecomputere eller netværk husker du?"
  ]
];

# SexyLardi's Super Sjove Spørgeleg

Et quizspil til fester, der kører direkte i browseren.

**Spil her:** https://b0ndemand.github.io/SSSS/

Dine quizzer og spil gemmes kun i din egen browser. Brug *Eksporter quiz* / *Importer quiz* under *Rediger quiz* for at flytte eller dele quizzer.

Under *Rediger quiz* kan du tilføje et billede fra din enhed til hvert spørgsmål, også finalespørgsmålet. Billederne tilpasses og gemmes sammen med quizzen og følger med ved eksport. Under spillet tilpasses billedhøjden til pladsen omkring spørgsmål, svar og pointknapper uden at beskære billedet. Ved behov bruges et mere kompakt layout; meget lange tekster eller mange hold kan stadig kræve rulning på små skærme. Spørgsmål uden billeder beholder deres placering og tekststørrelse, når svar og pointknapper vises; meget lange spørgsmål gøres mere kompakte én gang, så de så vidt muligt kan vises uden rulning. Browserens lagerplads er begrænset. Billeder vises på spilskærmen og sendes ikke til quizmastertelefonen.

De indbyggede quizzer ligger i `published-quizzes.js`. Når en quiz ændres, hæves `PUBLISHED_QUIZZES_VERSION`, og quizzens `publishedIn` sættes til samme tal. Så erstattes kun den quiz én gang hos eksisterende spillere (egne ændringer i netop den quiz overskrives); andre quizzer røres ikke. Billedkilder og licenser findes under infoikonets "Billedkilder og licenser" og ved redigering, men vises ikke på spørgsmålsskærmen under spillet. De følger med ved eksport; de indbyggede billeder er skaleret og komprimeret.

Spørgsmålsopdateringer udskydes, mens et spil er i gang, og et eksisterende finalespørgsmål bevares. Hvis browseren ikke kan gemme, vises en advarsel med mulighed for at prøve igen. Behold siden åben, og eksporter quizzerne, før du frigør lagerplads; ikke-gemte ændringer forsvinder ved genindlæsning.

Finalen viser først kategorien, mens holdene sætter deres indsatser. Når indsatserne er låst, vises spørgsmålet og eventuelle billeder, og holdene har 30 sekunder til at skrive svar på papir. Med lyd slået til lyder neutrale bip i de sidste tre sekunder; tidsudløbet afspiller ikke en lyd for forkert svar. "Vis svaret" kan bruges når som helst under nedtællingen for at stoppe tiden og gå videre til bedømmelsen. Point ændres først, når holdene er bedømt, og slutresultatet beregnes. Finalekategorien kan angives i quizeditoren; uden en kategori bruges quiznavnet. Nedtællingen bevares ved genindlæsning og sættes på pause, når info- eller annulleringsdialogen er åben.

Udvikling: Åbn `release-tests.html` fra samme mappe eller en lokal webserver for at køre regressionstest. Testene bruger isoleret lager og ændrer ikke dine gemte quizzer. Telefonforbindelser og mikrofoninput simuleres; rigtige telefoner og mikrofontilladelser skal også afprøves manuelt.

Når telefonbuzzere er slået til, kan hvert hold optage en buzzerlyd på op til to sekunder. Optagelsen sendes via offentlige forbindelsestjenester til spillets enhed og gemmes kun midlertidigt i hukommelsen. Telefonens optagelse forsvinder, når dens side genindlæses. Standardlyden bruges, hvis ingen optagelse er tilgængelig.
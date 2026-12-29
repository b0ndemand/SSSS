# SexyLardi's Super Sjove Spørgeleg

Et quizspil til fester, der kører direkte i browseren.

**Spil her:** https://b0ndemand.github.io/SSSS/

Dine quizzer og spil gemmes kun i din egen browser. Brug *Eksporter quiz* / *Importer quiz* under *Rediger quiz* for at flytte eller dele quizzer.

Under *Rediger quiz* kan du tilføje et billede fra din enhed til hvert spørgsmål, også finalespørgsmålet. Billederne tilpasses og gemmes sammen med quizzen og følger med ved eksport. Browserens lagerplads er begrænset. Billeder vises på spilskærmen og sendes ikke til quizmastertelefonen.

De to indbyggede quizzer har et billedspørgsmål i hver kategori. Eksisterende ændrede spørgsmål overskrives ikke. Billedkilder og licenser vises sammen med billederne og følger med ved eksport; de indbyggede billeder er skaleret og komprimeret.

Spørgsmålsopdateringer udskydes, mens et spil er i gang, og et eksisterende finalespørgsmål bevares. Hvis browseren ikke kan gemme, vises en advarsel med mulighed for at prøve igen. Behold siden åben, og eksporter quizzerne, før du frigør lagerplads; ikke-gemte ændringer forsvinder ved genindlæsning.

Udvikling: Åbn `release-tests.html` fra samme mappe eller en lokal webserver for at køre regressionstest. Testene bruger isoleret lager og ændrer ikke dine gemte quizzer. Telefonforbindelser og mikrofoninput simuleres; rigtige telefoner og mikrofontilladelser skal også afprøves manuelt.

Når telefonbuzzere er slået til, kan hvert hold optage en buzzerlyd på op til to sekunder. Optagelsen sendes via offentlige forbindelsestjenester til spillets enhed og gemmes kun midlertidigt i hukommelsen. Telefonens optagelse forsvinder, når dens side genindlæses. Standardlyden bruges, hvis ingen optagelse er tilgængelig.
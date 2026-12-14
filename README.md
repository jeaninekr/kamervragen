# Is mijn vraag al gesteld?

Een zoekwebsite om snel eerdere antwoorden op Kamervragen, Kamerbrieven en wetsbehandelingen over de onderwerpen van de afdeling Arbeid en Vermogen terug te vinden. Je plakt een (nieuwe) Kamervraag of typt een paar steekwoorden, en de site laat de best passende vraag-en-antwoordpassages zien. Elke passage heeft een bronvermelding en een link naar het officiële document.

## Hoe het werkt

- **Bron:** de open data van [officielebekendmakingen.nl](https://zoek.officielebekendmakingen.nl) (KOOP). Daarin staan alle Kamerstukken, Aanhangsels van de Handelingen (de antwoorden op Kamervragen) en Handelingen. De site zoekt live, dus nieuwe stukken zijn meteen vindbaar.
- **Ook de nieuwste stukken:** stukken van de laatste weken zijn vaak nog "onopgemaakt". Die hebben nog geen onderwerp-label en bestaan alleen als PDF. De site neemt ze toch mee en leest de PDF in de browser met [pdf.js](https://mozilla.github.io/pdf.js/) (meegeleverd in `lib/pdfjs`, Apache-2.0-licentie). Zulke resultaten krijgen het label "Nieuw · nog niet opgemaakt". Als de opgemaakte versie verschijnt, wordt automatisch die getoond.
- **Onderwerp Arbeid en Vermogen (standaard):** de site zoekt alleen in stukken die over minstens één A&V-onderwerp gaan: box 1 en heffingskortingen, box 2, box 3, koopkracht, erf- en schenkbelasting, Natuurschoonwet, aftrek specifieke zorgkosten, kansspelbelasting, verzekeringen (assurantiebelasting), loonbelasting, eigen woning en aftrekposten, pensioen en uitkeringen. Onder "Filters" vink je onderwerpen aan of uit. Daar kun je ook kiezen voor "Alle belastingen" of "Alle onderwerpen". Omdat A&V-stukken niet altijd het label *Belasting* hebben (koopkracht staat vaak onder *Begroting*, pensioen onder *Sociale zekerheid*), kijkt de site ook onder die labels. Elk resultaat krijgt een label met het onderwerp of de onderwerpen waar het over gaat. Periode standaard vanaf 2018.
- **Slim zoeken:**
  1. De site haalt de belangrijke woorden uit de vraag. Woorden als "de leden van de fractie vragen", namen van Kamerleden en partijnamen vallen weg.
  2. Hij zoekt ook op synoniemen en schrijfvarianten (zie `js/synoniemen.js`), bijvoorbeeld crypto, cryptovaluta en crypto-activa.
  3. Hij zoekt de documenten waarin de meeste en zeldzaamste termen samen voorkomen.
  4. Die documenten worden opgehaald en opgedeeld in passages (vraag + antwoord, of alinea's onder een kopje).
  5. De passages worden op relevantie gerangschikt. Een passage met vraag én antwoord weegt zwaarder; een vraag uit een verslag (zonder antwoord) weegt lichter.
  6. Algemene woorden uit de vraag ("ontstaan", "risico") tellen mee bij het rangschikken, maar worden niet gebruikt om stukken te zoeken. Dat scheelt veel zoekvragen en houdt grote, weinig relevante stukken (zoals begrotingen) buiten de resultaten.
- **Debatten (optioneel):** zet onder *Filters* "Ook plenaire debatten doorzoeken" aan om ook in de Handelingen te zoeken. Handig bij mondelinge beantwoording: wat zei de bewindspersoon eerder in de Kamer? Een debat wordt per spreker opgedeeld (de spreker staat boven de passage) en het antwoord van de bewindspersoon weegt zwaarder dan de inbreng van Kamerleden. In de tekst voor de chatbot staat "Plenair debat in de Eerste/Tweede Kamer · Spreker: …".
- **Toezeggingen en moties:** passages waarin het kabinet een toezegging doet of noemt krijgen het label "Toezegging"; vraagt een Kamerlid om een toezegging, dan staat er "Vraagt om toezegging". Moties krijgen het label "Motie". Met "Alleen toezeggingen en moties" boven de resultaten zie je alleen die passages. Onder de resultaten staat een (dichtgeklapt) blok **Toezeggingen in de Tweede Kamer**: toezeggingen van het ministerie van Financiën uit de open data van de Tweede Kamer (gegevensmagazijn.tweedekamer.nl) die bij je zoektermen passen, met status (openstaand of afgedaan). Toezeggingen in de Eerste Kamer staan niet in open data; die staan in het toezeggingenregister op eerstekamer.nl.
- **Snel bij herhaald zoeken:** opgehaalde stukken en paginateksten worden in de browser bewaard (de laatste 300). Een tweede zoekopdracht over hetzelfde onderwerp, en het opzoeken van paginanummers bij het kopiëren, gaat daardoor veel sneller. Grote verzameldocumenten zoals begrotingen en jaarverslagen van andere ministeries worden alleen nog opgehaald als ze echt goed bij de vraag passen; stukken van Financiën zelf (zoals de Miljoenennota en het bijlagenboek) gewoon wel.
- **Eerste resultaten meteen:** zodra de meest kansrijke stukken binnen zijn, zie je al resultaten. De rest komt er tijdens het zoeken bij. Bronnen aanvinken kan als het zoeken klaar is.
- **Verslagen met alleen vragen:** een (voorlopig, nader, tweede) verslag bij een wetsvoorstel bevat alleen vragen van de Kamer. Zulke resultaten krijgen het label "Verslag (alleen vragen)" en een melding dat het antwoord in de nota naar aanleiding van het verslag of de memorie van antwoord staat. In de tekst voor de chatbot staan ze als "Vraag uit een verslag (dit stuk bevat geen antwoord)".
- **Filteren en sorteren:** zoek binnen één of meer dossiers (bijvoorbeeld `37053`) via "Filters". Binnen een dossier zoekt de site in alle stukken van dat dossier, ongeacht het onderwerp-label. Boven de resultaten kun je sorteren (standaard *Nieuwste eerst*: de best passende passages, met de nieuwste bovenaan; of *Meest relevant*; je keuze wordt onthouden), kiezen welke **soort stuk** je wilt zien (bijvoorbeeld alleen de memorie van toelichting, alleen nota's naar aanleiding van het verslag of alleen antwoorden op Kamervragen; met het aantal per soort) en alleen vraag-en-antwoordpassages of alleen stukken van de laatste 2 jaar tonen.
- **Actualiteit:** antwoorden ouder dan 2 jaar krijgen een waarschuwing. Staat er in hetzelfde dossier een nieuwer stuk van het kabinet tussen de resultaten (bijvoorbeeld een nota, memorie van antwoord of Kamerbrief), dan wordt daarnaar verwezen. Vragenverslagen, moties en verslagen van deskundigenbijeenkomsten tellen daarvoor niet mee, omdat daarin geen nieuwere kabinetslijn staat. Staat dezelfde tekst in meerdere stukken (bijvoorbeeld in de nota aan de Tweede Kamer én in de memorie van antwoord aan de Eerste Kamer), dan zie je hem één keer, met "Dezelfde tekst staat ook in: …".
- **Conceptantwoord met een AI-chatbot.** Kies eerst **Schriftelijke beantwoording** (antwoord voor een nota of Kamerbrief) of **Mondelinge beantwoording** (Q&A voor de bewindspersoon in een debat, volgens het Q&A-sjabloon: Kamerlid en partij, Q, A en "Bij doorvragen"). Elke soort heeft een eigen set prompts, in twee delen:
  - **Kopieer vaste instructie** (deel A): plak die één keer als eerste bericht in een nieuw chatgesprek, samen met de bijlagen die de instructie noemt.
  - **Kopieer vraag + bronnen** (deel B): per Kamervraag. De fractie wordt automatisch uit de vraag gehaald (aanpasbaar). De aangevinkte passages gaan mee met vindplaats, datum, **paginanummer** (opgezocht in de PDF), aan welke Kamer het stuk gericht is en de letterlijke tekst.
  - Beide prompts zijn aan te passen onder *Prompts instellen*. Ze worden alleen in je eigen browser bewaard. Met **Deel met collega's** maak je een link waarmee collega's jouw prompts en instellingen in één keer overnemen. De prompts staan in het #-deel van de link, dat niet naar een server wordt gestuurd en niet op GitHub komt.
- **Bronnen downloaden:** met **Download bronnen** in het blok Conceptantwoord download je de aangevinkte stukken, elk bestand los in zijn eigen formaat: de officiële PDF, de Word-versie (.odt, opent in Word; de nieuwste, nog onopgemaakte stukken bestaan alleen als PDF) en een *Bronnenlijst.txt* met per bron de vindplaats, het paginanummer, de link, de passage en de bestandsnaam. Onder de knop vink je aan welke soorten je wilt (wordt onthouden). De bestanden zijn genummerd in dezelfde volgorde als de bronnen voor de chatbot. De browser kan de eerste keer vragen of de site meerdere bestanden mag downloaden: kies dan *Toestaan*.
- **Niveau 1:** stel onder *Filters* een of meer dossiers in (bijvoorbeeld `37053, 36748`). Dat dossier wordt bij elke zoekopdracht apart doorzocht. De resultaten staan bovenaan met het label "Niveau 1" en worden in de bronnenlijst als [niveau 1] of [niveau 2] gemarkeerd.
- **Notities (tweede tabblad):** schrijf per vraag je antwoord of aantekeningen, bijvoorbeeld het antwoord van de chatbot. Bij elk zoekresultaat zet **Zet in notitie** de passage met vindplaats in de notitie van die vraag. **Maak notitie van deze vraag** (in het blok Conceptantwoord) maakt een notitie met de vraag, het sjabloon voor schriftelijke of mondelinge beantwoording (Q&A) en de aangevinkte bronnen. Notities worden automatisch bewaard, alleen in je eigen browser op deze computer. Ze gaan niet naar GitHub of naar collega's. Maak daarom af en toe een back-up (onder *Opslaan en back-up*), of download alles als tekstbestand.
- **Links delen:** de zoekvraag staat in de adresbalk (`?q=…`), dus je kunt een zoekopdracht doorsturen naar een collega.

Er is geen server en geen database nodig. Alles draait in de browser. Er wordt niets verstuurd behalve de zoekopdrachten naar officielebekendmakingen.nl en (voor toezeggingen) naar de open data van de Tweede Kamer. Prompts, instellingen en notities worden alleen in je eigen browser bewaard.

## Synoniemen aanvullen

Open `js/synoniemen.js` en voeg een regel toe, bijvoorbeeld:

```js
["box 2", "aanmerkelijk belang", "ab-heffing"],
```

Gebruik kleine letters en geen accenten. Na het opslaan (commit) is de aanpassing binnen een minuut online.

## Onderwerpen aanpassen

De A&V-onderwerpen en de woorden waarop per onderwerp wordt gezocht staan in `js/onderwerpen.js`. Voeg woorden toe (kleine letters, meervouden los erbij) of voeg een heel onderwerp toe door een regel te kopiëren en een eigen `id` te geven.

## Online zetten met GitHub Pages

1. Zet deze bestanden in een GitHub-repository.
2. Ga in de repository naar **Settings → Pages**.
3. Kies bij *Source*: **Deploy from a branch**, branch **main**, map **/ (root)**, en klik op *Save*.
4. Na ongeveer een minuut staat de site op `https://<gebruikersnaam>.github.io/<repository-naam>/`.

## Inloggen

GitHub Pages kan zelf geen login afdwingen. Omdat de site alleen openbare stukken toont en niets opslaat, is dat voor deze versie geen probleem. Wil je toch dat alleen je team erbij kan, zet de site dan op **Cloudflare Pages** (gratis), gekoppeld aan deze GitHub-repository. Met **Cloudflare Access** (gratis tot 50 gebruikers) loggen teamleden dan in met een eenmalige code per e-mail. Een login is wel nodig zodra de site zelf een AI-dienst gaat aanroepen, omdat er dan kosten per gebruik zijn.

## Zelf testen

Je kunt de site lokaal draaien met een eenvoudige webserver:

```bash
python3 -m http.server 8000
```

Open daarna http://localhost:8000. De zoeklogica kun je ook los testen met Node 22 of nieuwer:

```bash
node test/voorbeelden.mjs
```

## Bestanden

| Bestand | Inhoud |
|---|---|
| `index.html` | De pagina |
| `css/style.css` | Opmaak (ondersteunt ook donkere modus) |
| `js/app.js` | Gebruikersinterface: resultaten, selectie, prompt kopiëren |
| `js/search.js` | Zoeklogica: termen bepalen, zoekdienst bevragen, passages rangschikken |
| `js/pdf.js` | Tekst uit PDF's halen (recente stukken) |
| `lib/pdfjs/` | pdf.js-bibliotheek van Mozilla |
| `js/synoniemen.js` | Synoniemenlijst (zelf aan te vullen) |
| `js/onderwerpen.js` | A&V-onderwerpen met hun zoekwoorden (zelf aan te vullen) |
| `js/notities.js` | Het tabblad Notities (opslaan in de browser, back-up) |
| `js/toezeggingen.js` | Toezeggingen uit de open data van de Tweede Kamer |
| `js/cache.js` | Geheugen in de browser voor opgehaalde stukken en paginateksten |
| `test/` | Testscripts met voorbeeldvragen |

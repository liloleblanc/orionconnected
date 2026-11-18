# 9,056 airports have a name on the boards; 6,572 of them from the map's table of places

Every airport the boards print by name, anywhere in the world: the gate's destination and origin, its map label,
the departures and arrivals rows, the belt sign, the companion app and the destination card.

- **Name on the boards** is what a departures row prints before the code, in English.
- **In French** is filled only where a French board prints the name otherwise (a country after a comma is
  written in the language on screen, and is listed in English only, as OurAirports names the country).
- **+** marks the 6,572 airports the boards name from the map's table of places
  (`fids-current/js/earth-places.js`, from OurAirports, public domain): the airports of the Americas since
  v24152, and every other since v24167, when the table was filled with every airport OurAirports gives an
  IATA code (read 2026-11-18). Before that they printed their three-letter code: a gate to Río Hato read "Rih",
  a gate at Orlando to St. Louis Downtown "CPS", the gates at Sydney "Apw" for Apia. The other
  2,484 are named by the board's own tables (`CITY` and `CITY_FR` in `fids-current/js/fids-core.js`).
- Where a name is another place's too, it is printed with its state, province or country, as the map under the
  rows prints it ("London, KY", "Valencia, Venezuela", "Perth, United Kingdom"). A city's second airport takes
  the city's name ("St Louis" for St. Louis Downtown, "London" for Biggin Hill).

This file is written by `node scripts/names/airport-list.js` from the board's own code and tables, and
`tests/airport-names.test.js` fails when the two differ. 239 countries and territories, sorted by country,
then by name. (It replaces `docs/airport-names-americas.md`, the list of the Americas alone.)

| Code | Name on the boards | In French | Country or territory | |
|---|---|---|---|---|
| OAI | Bagram |  | Afghanistan | + |
| BIN | Bamyan |  | Afghanistan | + |
| OAA | Baraki Barak |  | Afghanistan | + |
| CCN | Chaghcharan |  | Afghanistan | + |
| DAZ | Darwaz |  | Afghanistan | + |
| FAH | Farah |  | Afghanistan | + |
| FBD | Fayzabad |  | Afghanistan | + |
| GRG | Gardez |  | Afghanistan | + |
| GZI | Ghazni |  | Afghanistan | + |
| HEA | Herat | Hérat | Afghanistan | + |
| JAA | Jalalabad |  | Afghanistan | + |
| KBL | Kabul | Kaboul | Afghanistan | + |
| KDH | Kandahar |  | Afghanistan | + |
| KHT | Khost |  | Afghanistan | + |
| OLR | Khost |  | Afghanistan | + |
| KWH | Khwahan |  | Afghanistan | + |
| UND | Kunduz |  | Afghanistan | + |
| BST | Lashkar Gah |  | Afghanistan | + |
| OAZ | Lashkar Gah |  | Afghanistan | + |
| MMZ | Maymana |  | Afghanistan | + |
| MZR | Mazar-i-Sharif |  | Afghanistan | + |
| URZ | Orūzgān |  | Afghanistan | + |
| LQN | Qala-i-Naw |  | Afghanistan | + |
| DWR | Reg |  | Afghanistan | + |
| SBF | Sardeh Band |  | Afghanistan | + |
| OAS | Sharana |  | Afghanistan | + |
| OAH | Shindand |  | Afghanistan | + |
| SGA | Shiveh |  | Afghanistan | + |
| KUR | Skazar |  | Afghanistan | + |
| TQN | Taleqan |  | Afghanistan | + |
| TII | Tarinkot |  | Afghanistan | + |
| URN | Urgun |  | Afghanistan | + |
| KFZ | Kukës |  | Albania | + |
| TIA | Tirana |  | Albania |  |
| AZR | Adrar |  | Algeria | + |
| ALG | Algiers | Alger | Algeria |  |
| AAE | Annaba |  | Algeria | + |
| BLJ | Batna |  | Algeria | + |
| CBH | Béchar |  | Algeria | + |
| BJA | Béjaïa |  | Algeria | + |
| BSK | Biskra |  | Algeria | + |
| BMW | Bordj Badji Mokhtar |  | Algeria | + |
| BUJ | Bou Saada |  | Algeria | + |
| CFK | Chlef |  | Algeria | + |
| CZL | Constantine |  | Algeria |  |
| DJG | Djanet |  | Algeria | + |
| EBH | El Bayadh |  | Algeria | + |
| ELG | El Menia |  | Algeria | + |
| ELU | El Oued |  | Algeria | + |
| GHA | Ghardaïa |  | Algeria | + |
| MUW | Ghriss |  | Algeria | + |
| HME | Hassi Messaoud |  | Algeria | + |
| HRM | Hassi R'mel |  | Algeria | + |
| VVZ | Illizi |  | Algeria | + |
| IAM | In Aménas |  | Algeria | + |
| INF | In Guezzam |  | Algeria | + |
| INZ | In Salah |  | Algeria | + |
| GJL | Jijel |  | Algeria | + |
| LOO | Laghouat |  | Algeria | + |
| MZW | Mecheria |  | Algeria | + |
| ORN | Oran |  | Algeria |  |
| OGX | Ouargla |  | Algeria | + |
| MQV | Sayada |  | Algeria | + |
| QSF | Sétif |  | Algeria | + |
| BFW | Sidi Bel Abbès |  | Algeria | + |
| TAF | Tafraoui |  | Algeria | + |
| TMR | Tamanrasset |  | Algeria | + |
| TEE | Tébessa |  | Algeria | + |
| TID | Tiaret |  | Algeria | + |
| TMX | Timimoun |  | Algeria | + |
| TIN | Tindouf |  | Algeria | + |
| TLM | Tlemcen |  | Algeria | + |
| TGR | Touggourt |  | Algeria | + |
| FTI | Fitiuta |  | American Samoa | + |
| OFU | Ofu |  | American Samoa | + |
| PPG | Pago Pago |  | American Samoa |  |
| ALV | Escaldes-Engordany |  | Andorra | + |
| AZZ | Ambriz |  | Angola | + |
| ANL | Andulo |  | Angola | + |
| BUG | Benguela |  | Angola | + |
| CAB | Cabinda |  | Angola | + |
| CFF | Cafunfo |  | Angola | + |
| CNZ | Cangamba |  | Angola | + |
| KNP | Capanda |  | Angola | + |
| CBT | Catumbela |  | Angola | + |
| CAV | Cazombo |  | Angola | + |
| PGI | Chitato |  | Angola | + |
| CTI | Cuito Cuanavale |  | Angola | + |
| DRC | Dirico |  | Angola | + |
| DUE | Dundo |  | Angola | + |
| NOV | Huambo |  | Angola | + |
| JMB | Jamba |  | Angola | + |
| SVP | Kuito |  | Angola | + |
| LLT | Lobito |  | Angola | + |
| LAD | Luanda |  | Angola |  |
| NBJ | Luanda |  | Angola | + |
| UAL | Luau |  | Angola | + |
| SDD | Lubango |  | Angola | + |
| LBZ | Lucapa |  | Angola | + |
| LUO | Luena |  | Angola | + |
| GGC | Lumbala N'guimbo |  | Angola | + |
| LZM | Luzamba |  | Angola | + |
| MEG | Malanje |  | Angola | + |
| SSY | Mbanza Congo |  | Angola | + |
| SPP | Menongue |  | Angola | + |
| MSZ | Moçâmedes |  | Angola | + |
| NDF | N'dalatando |  | Angola | + |
| ARZ | N'zeto |  | Angola | + |
| GXG | Negage |  | Angola | + |
| NZA | Nzagi |  | Angola | + |
| VPE | Ondjiva |  | Angola | + |
| PBN | Port Amboim |  | Angola | + |
| CTV | Saurimo |  | Angola | + |
| VHC | Saurimo |  | Angola | + |
| SZA | Soyo |  | Angola | + |
| NDD | Sumbe |  | Angola | + |
| UGO | Uige |  | Angola | + |
| CEO | Waco Kungo |  | Angola | + |
| XGN | Xangongo |  | Angola | + |
| AXA | Anguilla |  | Anguilla |  |
| UGL | Union Glacier |  | Antarctica | + |
| TNM | Villa Las Estrellas |  | Antarctica | + |
| ANU | Antigua |  | Antigua and Barbuda |  |
| BBQ | Barbuda |  | Antigua and Barbuda | + |
| ARR | Alto Rio Senguerr |  | Argentina | + |
| BHI | Bahía Blanca |  | Argentina |  |
| QRF | Bragado |  | Argentina | + |
| AEP | Buenos Aires · Aeroparque |  | Argentina |  |
| EZE | Buenos Aires · Ezeiza |  | Argentina |  |
| CVI | Caleta Olivia |  | Argentina | + |
| CPG | Carmen de Patagones |  | Argentina | + |
| CTC | Catamarca |  | Argentina |  |
| CRR | Ceres |  | Argentina | + |
| CNT | Charata |  | Argentina | + |
| HOS | Chos Malal |  | Argentina | + |
| JSM | Chubut |  | Argentina | + |
| CLX | Clorinda |  | Argentina | + |
| CRD | Comodoro Rivadavia |  | Argentina |  |
| COC | Concordia |  | Argentina | + |
| COR | Cordoba |  | Argentina |  |
| CSZ | Coronel Suarez |  | Argentina | + |
| CNQ | Corrientes |  | Argentina |  |
| UZU | Curuzú Cuatiá |  | Argentina | + |
| CUT | Cutral Có |  | Argentina | + |
| EHL | El Bolsón |  | Argentina | + |
| FTE | El Calafate |  | Argentina |  |
| ELO | El Dorado, Argentina |  | Argentina | + |
| EMX | El Maitén |  | Argentina | + |
| EPA | El Palomar |  | Argentina | + |
| EQS | Esquel |  | Argentina |  |
| FMA | Formosa |  | Argentina |  |
| GPO | General Pico |  | Argentina | + |
| GNR | General Roca |  | Argentina | + |
| VGS | General Villegas |  | Argentina | + |
| GGS | Gobernador Gregores |  | Argentina | + |
| OYA | Goya |  | Argentina | + |
| GHU | Gualeguaychú |  | Argentina | + |
| IGB | Ingeniero Jacobacci |  | Argentina | + |
| LCM | La Cumbre |  | Argentina | + |
| LPG | La Plata |  | Argentina | + |
| IRJ | La Rioja |  | Argentina |  |
| CVH | Lafontaine |  | Argentina | + |
| LHS | Las Heras |  | Argentina |  |
| LLS | Las Lomitas |  | Argentina | + |
| LCP | Loncopue |  | Argentina | + |
| LMD | Los Menucos |  | Argentina | + |
| LGS | Malargüe |  | Argentina | + |
| MQD | Maquinchao |  | Argentina | + |
| MDQ | Mar del Plata |  | Argentina |  |
| MDZ | Mendoza |  | Argentina |  |
| MDX | Mercedes |  | Argentina | + |
| RLO | Merlo |  | Argentina | + |
| MJR | Miramar |  | Argentina | + |
| MCS | Monte Caseros |  | Argentina | + |
| NEC | Necochea |  | Argentina |  |
| NQN | Neuquén |  | Argentina |  |
| OVR | Olavarria |  | Argentina | + |
| ORA | Orán, Argentina |  | Argentina | + |
| PRA | Parana |  | Argentina |  |
| AOL | Paso de los Libres |  | Argentina | + |
| PEH | Pehuajó |  | Argentina | + |
| PMQ | Perito Moreno |  | Argentina |  |
| PSS | Posadas |  | Argentina |  |
| PRQ | Presidencia Roque Sáenz Peña |  | Argentina | + |
| PUD | Puerto Deseado |  | Argentina |  |
| IGR | Puerto Iguazu |  | Argentina |  |
| PMY | Puerto Madryn |  | Argentina |  |
| RZA | Puerto Santa Cruz |  | Argentina | + |
| RAF | Rafaela |  | Argentina | + |
| REL | Rawson |  | Argentina |  |
| RCQ | Reconquista |  | Argentina | + |
| RES | Resistencia |  | Argentina |  |
| RDS | Rincón de los Sauces |  | Argentina | + |
| RCU | Río Cuarto |  | Argentina | + |
| RGL | Rio Gallegos |  | Argentina |  |
| RGA | Rio Grande |  | Argentina |  |
| ROY | Rio Mayo |  | Argentina | + |
| RYO | Río Turbio |  | Argentina | + |
| ROS | Rosario |  | Argentina |  |
| SLA | Salta |  | Argentina |  |
| OES | San Antonio Oeste |  | Argentina | + |
| BRC | San Carlos de Bariloche |  | Argentina |  |
| UAQ | San Juan |  | Argentina |  |
| ULA | San Julián |  | Argentina | + |
| LUQ | San Luis |  | Argentina |  |
| CPC | San Martín de los Andes |  | Argentina |  |
| TUC | San Miguel de Tucumán |  | Argentina |  |
| AFA | San Rafael |  | Argentina |  |
| JUJ | San Salvador de Jujuy |  | Argentina |  |
| SFN | Santa Fe |  | Argentina |  |
| RSA | Santa Rosa |  | Argentina |  |
| SST | Santa Teresita |  | Argentina |  |
| SDE | Santiago del Estero |  | Argentina |  |
| OLN | Sarmiento |  | Argentina | + |
| SGV | Sierra Grande |  | Argentina | + |
| NCJ | Sunchales |  | Argentina | + |
| TDL | Tandil |  | Argentina | + |
| TTG | Tartagal |  | Argentina | + |
| RHD | Termas de Río Hondo |  | Argentina |  |
| OYO | Tres Arroyos |  | Argentina | + |
| USH | Ushuaia |  | Argentina |  |
| VCF | Valcheta |  | Argentina | + |
| VDM | Viedma |  | Argentina |  |
| VDR | Villa Dolores |  | Argentina | + |
| VLG | Villa Gesell |  | Argentina | + |
| VME | Villa Mercedes |  | Argentina | + |
| APZ | Zapala |  | Argentina | + |
| LWN | Gyumri |  | Armenia | + |
| YUK | Kapan |  | Armenia | + |
| EVN | Yerevan | Erevan | Armenia | + |
| AUA | Aruba |  | Aruba |  |
| ABG | Abingdon Downs |  | Australia | + |
| ADL | Adelaide |  | Australia |  |
| AGW | Agnew |  | Australia | + |
| ALH | Albany |  | Australia |  |
| ABX | Albury |  | Australia |  |
| AXL | Alexandria, Australia |  | Australia | + |
| ASP | Alice Springs |  | Australia |  |
| ABH | Alpha |  | Australia | + |
| LNH | Alpurrurulam |  | Australia | + |
| AYD | Alroy Downs |  | Australia | + |
| AWN | Alton Downs |  | Australia | + |
| AMT | Amata |  | Australia | + |
| AMX | Ammaroo |  | Australia | + |
| ADO | Andamooka |  | Australia | + |
| ANZ | Angus Downs |  | Australia | + |
| TTX | Anjo Peninsula |  | Australia | + |
| AYL | Anthony Lagoon |  | Australia | + |
| AXC | Aramac |  | Australia | + |
| ARY | Ararat |  | Australia | + |
| GYL | Argyle |  | Australia | + |
| ARM | Armidale |  | Australia |  |
| AAB | Arrabury |  | Australia | + |
| AUD | Augustus Downs |  | Australia | + |
| AUU | Aurukun |  | Australia | + |
| AWP | Austral Downs |  | Australia | + |
| AVG | Auvergne |  | Australia | + |
| AYR | Ayr |  | Australia | + |
| BDD | Badu Island |  | Australia | + |
| BSJ | Bairnsdale |  | Australia | + |
| LCN | Balcanoona |  | Australia | + |
| BQW | Balgo |  | Australia | + |
| BBL | Ballera |  | Australia | + |
| BNK | Ballina |  | Australia |  |
| BZD | Balranald |  | Australia | + |
| ABM | Bamaga |  | Australia | + |
| BYX | Baniyala |  | Australia | + |
| BCI | Barcaldine |  | Australia |  |
| BYP | Barimunya |  | Australia | + |
| BKP | Barkly Downs |  | Australia | + |
| BWB | Barrow Island |  | Australia | + |
| NMP | Basalt |  | Australia | + |
| BVW | Batavia Downs |  | Australia | + |
| BHS | Bathurst |  | Australia |  |
| BRT | Bathurst Island |  | Australia | + |
| BDW | Bedford Downs |  | Australia | + |
| BEU | Bedourie |  | Australia |  |
| BLN | Benalla |  | Australia | + |
| BXG | Bendigo |  | Australia | + |
| BTX | Betoota |  | Australia | + |
| BVZ | Beverley Springs |  | Australia | + |
| BCZ | Bickerton Island |  | Australia | + |
| BIW | Billiluna |  | Australia | + |
| THG | Biloela |  | Australia |  |
| ZBL | Biloela |  | Australia | + |
| BVI | Birdsville |  | Australia |  |
| BZP | Bizant |  | Australia | + |
| BKQ | Blackall |  | Australia |  |
| BLT | Blackwater |  | Australia | + |
| BFC | Bloomfield River |  | Australia | + |
| GIC | Boigu Island |  | Australia | + |
| BLS | Bollon |  | Australia | + |
| BCK | Bolwarra |  | Australia | + |
| OCM | Boolgeeda |  | Australia | + |
| BOX | Borroloola |  | Australia | + |
| BQL | Boulia |  | Australia |  |
| BRK | Bourke |  | Australia |  |
| ZBO | Bowen |  | Australia | + |
| BMP | Brampton Island |  | Australia | + |
| BWQ | Brewarrina |  | Australia | + |
| BHT | Brighton Downs |  | Australia | + |
| BNE | Brisbane |  | Australia |  |
| BHQ | Broken Hill |  | Australia |  |
| BME | Broome |  | Australia |  |
| BTD | Brunette Downs |  | Australia | + |
| BIP | Bulimba |  | Australia | + |
| BUY | Bunbury |  | Australia | + |
| BDB | Bundaberg |  | Australia |  |
| BUC | Burketown |  | Australia | + |
| BWT | Burnie |  | Australia |  |
| BQB | Busselton |  | Australia | + |
| CGV | Caiguna |  | Australia | + |
| CNS | Cairns |  | Australia |  |
| CUD | Caloundra |  | Australia | + |
| CDU | Camden |  | Australia | + |
| CFI | Camfield |  | Australia | + |
| CML | Camooweal |  | Australia | + |
| NIF | Camp Nifty |  | Australia | + |
| CBR | Canberra |  | Australia |  |
| CBY | Canobie |  | Australia | + |
| CBI | Cape Barren Island |  | Australia | + |
| CQP | Cape Flattery |  | Australia | + |
| CRY | Carlton Hill |  | Australia | + |
| CVQ | Carnarvon |  | Australia |  |
| CFP | Carpentaria Downs |  | Australia | + |
| CSI | Casino |  | Australia | + |
| CTR | Cattle Creek |  | Australia | + |
| CED | Ceduna |  | Australia |  |
| CES | Cessnock |  | Australia | + |
| CTL | Charleville |  | Australia |  |
| CXT | Charters Towers |  | Australia | + |
| CRH | Cherrabah |  | Australia | + |
| CBC | Cherrabun |  | Australia | + |
| LLG | Chillagoe |  | Australia | + |
| CCL | Chinchilla |  | Australia | + |
| CKW | Christmas Creek |  | Australia | + |
| CMQ | Clermont |  | Australia | + |
| CVC | Cleve |  | Australia | + |
| CFH | Clifton Hills |  | Australia | + |
| CNJ | Cloncurry |  | Australia |  |
| KFE | Cloudbreak Village |  | Australia | + |
| CZY | Cluny |  | Australia | + |
| CAZ | Cobar |  | Australia |  |
| CNC | Coconut Island |  | Australia | + |
| CUQ | Coen |  | Australia |  |
| CFS | Coffs Harbour |  | Australia |  |
| XCO | Colac Otway Shire |  | Australia | + |
| CRB | Collarenebri |  | Australia | + |
| CIE | Collie |  | Australia | + |
| KCE | Collinsville |  | Australia | + |
| CBX | Condobolin |  | Australia | + |
| CPD | Coober Pedy |  | Australia |  |
| CDA | Cooinda |  | Australia | + |
| CTN | Cooktown |  | Australia |  |
| CLH | Coolah |  | Australia | + |
| COY | Coolawanyah |  | Australia | + |
| COB | Coolibah |  | Australia | + |
| OOM | Cooma |  | Australia |  |
| COJ | Coonabarabran |  | Australia | + |
| CNB | Coonamble |  | Australia |  |
| CJF | Coondewanna |  | Australia | + |
| CRJ | Coorabie |  | Australia | + |
| CMD | Cootamundra |  | Australia | + |
| ODL | Cordillo Downs |  | Australia | + |
| CWW | Corowa |  | Australia | + |
| CYG | Corryong |  | Australia | + |
| GYZ | Cosmo Newbery |  | Australia | + |
| CWR | Cowarie |  | Australia | + |
| CCW | Cowell |  | Australia | + |
| CWT | Cowra |  | Australia | + |
| CSD | Cresswell Downs |  | Australia | + |
| CKI | Croker Island |  | Australia | + |
| CDQ | Croydon |  | Australia | + |
| CUG | Cudal |  | Australia | + |
| CUY | Cue |  | Australia | + |
| WCD | Cundeelee |  | Australia | + |
| CMA | Cunnamulla |  | Australia |  |
| DJR | Dajarra |  | Australia | + |
| DBY | Dalby |  | Australia | + |
| DGD | Dalgaranga |  | Australia | + |
| DYW | Daly Waters |  | Australia | + |
| BEE | Dampier Peninsula |  | Australia | + |
| NLF | Darnley Island |  | Australia | + |
| DRW | Darwin |  | Australia |  |
| DVP | Davenport Downs |  | Australia | + |
| DLV | Delissaville |  | Australia | + |
| DDN | Delta Downs |  | Australia | + |
| MJK | Denham |  | Australia |  |
| DNQ | Deniliquin |  | Australia | + |
| DCN | Derby |  | Australia | + |
| DRB | Derby |  | Australia | + |
| DPO | Devonport |  | Australia |  |
| DYM | Diamantina Lakes |  | Australia | + |
| DRN | Dirranbandi |  | Australia | + |
| DMD | Doomadgee |  | Australia | + |
| DNG | Doongan |  | Australia | + |
| DRD | Dorunda Outstation |  | Australia | + |
| DRY | Drysdale River |  | Australia | + |
| DBO | Dubbo |  | Australia |  |
| DLK | Dulkaninna |  | Australia | + |
| DNB | Dunbar |  | Australia | + |
| DKI | Dunk Island |  | Australia | + |
| DHD | Durham Downs |  | Australia | + |
| DRR | Durrie |  | Australia | + |
| DYA | Dysart |  | Australia | + |
| ECH | Echuca |  | Australia | + |
| EIH | Einasleigh |  | Australia | + |
| ELC | Elcho Island |  | Australia |  |
| WHB | Eliwana |  | Australia | + |
| EKD | Elkedra |  | Australia | + |
| ERQ | Elrose |  | Australia | + |
| EMD | Emerald |  | Australia |  |
| ENB | Eneabba |  | Australia | + |
| EDD | Erldunda |  | Australia | + |
| ERB | Ernabella |  | Australia | + |
| EPR | Esperance |  | Australia |  |
| MEB | Essendon Fields |  | Australia |  |
| ETD | Etadunna |  | Australia | + |
| EUC | Eucla |  | Australia | + |
| EVD | Eva Downs |  | Australia | + |
| EVH | Evans Head |  | Australia | + |
| EXM | Exmouth |  | Australia | + |
| LEA | Exmouth |  | Australia |  |
| FIK | Finke |  | Australia | + |
| FLY | Finley |  | Australia | + |
| FIZ | Fitzroy Crossing |  | Australia |  |
| FLS | Flinders Island |  | Australia | + |
| FVL | Flora Valley |  | Australia | + |
| FRB | Forbes |  | Australia | + |
| FOS | Forrest |  | Australia | + |
| FOT | Forster |  | Australia | + |
| FSL | Fossil Downs |  | Australia | + |
| JFM | Fremantle |  | Australia | + |
| GBP | Gamboola |  | Australia | + |
| LEL | Gapuwiyak |  | Australia | + |
| GSC | Gascoyne Junction |  | Australia | + |
| GAH | Gayndah |  | Australia | + |
| AVV | Geelong |  | Australia |  |
| GEE | George Town |  | Australia | + |
| GTT | Georgetown, Australia |  | Australia | + |
| GET | Geraldton |  | Australia |  |
| GBV | Gibb |  | Australia | + |
| GBW | Ginbata |  | Australia | + |
| GLT | Gladstone |  | Australia |  |
| GLI | Glen Innes |  | Australia | + |
| GLG | Glengyle |  | Australia | + |
| GLM | Glenormiston |  | Australia | + |
| OOL | Gold Coast |  | Australia |  |
| GOO | Goondiwindi |  | Australia | + |
| GDD | Gordon Downs |  | Australia | + |
| GOS | Gosford |  | Australia | + |
| GUL | Goulburn |  | Australia | + |
| GFN | Grafton |  | Australia | + |
| GKL | Great Keppel Island |  | Australia | + |
| GVP | Greenvale |  | Australia | + |
| GGD | Gregory Downs |  | Australia | + |
| GFE | Grenfell |  | Australia | + |
| GFF | Griffith |  | Australia |  |
| GTE | Groote Eylandt |  | Australia |  |
| GUH | Gunnedah |  | Australia | + |
| GYP | Gympie |  | Australia | + |
| HCQ | Halls Creek |  | Australia | + |
| HLT | Hamilton, Australia |  | Australia | + |
| HTI | Hamilton Island |  | Australia |  |
| HWK | Hawker |  | Australia | + |
| HXX | Hay |  | Australia | + |
| HIS | Hayman Island |  | Australia | + |
| HIP | Headingly |  | Australia | + |
| HLV | Helenvale |  | Australia | + |
| HRY | Henbury |  | Australia | + |
| HMG | Hermannsburg |  | Australia | + |
| HVB | Hervey Bay |  | Australia |  |
| HIG | Highbury |  | Australia | + |
| HLL | Hillside |  | Australia | + |
| HBA | Hobart |  | Australia |  |
| HPE | Hope Vale |  | Australia | + |
| HTU | Hopetoun |  | Australia | + |
| HID | Horn |  | Australia |  |
| HSM | Horsham |  | Australia | + |
| HGD | Hughenden |  | Australia | + |
| HUB | Humbert River |  | Australia | + |
| IFF | Iffley |  | Australia | + |
| IDK | Indulkana |  | Australia | + |
| IGH | Ingham |  | Australia | + |
| INJ | Injune |  | Australia | + |
| IKP | Inkerman |  | Australia | + |
| INM | Innamincka |  | Australia | + |
| IFL | Innisfail |  | Australia | + |
| IVR | Inverell |  | Australia | + |
| IVW | Inverway |  | Australia | + |
| IBM | Iron Bridge |  | Australia | + |
| PEA | Ironstone |  | Australia | + |
| ISI | Isisford |  | Australia | + |
| JAB | Jabiru |  | Australia | + |
| JCK | Julia Creek |  | Australia | + |
| JUN | Jundah |  | Australia | + |
| JUR | Jurien Bay |  | Australia | + |
| KAX | Kalbarri |  | Australia | + |
| KGI | Kalgoorlie |  | Australia |  |
| KFG | Kalkarindji |  | Australia | + |
| KPP | Kalpower |  | Australia | + |
| DKV | Kaltukatjara |  | Australia | + |
| UBU | Kalumburu |  | Australia | + |
| KDS | Kamaran Downs |  | Australia | + |
| KDB | Kambalda West |  | Australia | + |
| KML | Kamileroi |  | Australia | + |
| PDN | Kangaroo Island |  | Australia | + |
| KQR | Karara |  | Australia | + |
| SLJ | Karijini |  | Australia | + |
| KTA | Karratha |  | Australia |  |
| KRB | Karumba |  | Australia | + |
| KNI | Katanning |  | Australia | + |
| KTR | Katherine |  | Australia | + |
| KPS | Kempsey |  | Australia | + |
| KYB | Ken's Bore |  | Australia | + |
| KRA | Kerang |  | Australia | + |
| KBD | Kimberley Downs |  | Australia | + |
| KNS | King Island |  | Australia |  |
| KGY | Kingaroy |  | Australia | + |
| KBJ | Kings Canyon |  | Australia | + |
| KCS | Kings Creek |  | Australia | + |
| KGC | Kingscote |  | Australia |  |
| KBB | Kirkimbie |  | Australia | + |
| OOD | Koodaideri |  | Australia | + |
| KCI | Koolan Island |  | Australia | + |
| KOH | Koolatah |  | Australia | + |
| KKP | Koolburra |  | Australia | + |
| KWM | Kowanyama |  | Australia |  |
| KUG | Kubin Island |  | Australia | + |
| KGR | Kulgera |  | Australia | + |
| KNX | Kununurra |  | Australia |  |
| KRD | Kurundi |  | Australia | + |
| LYT | Lady Elliot Island |  | Australia | + |
| HOK | Lajamanu |  | Australia | + |
| LGE | Lake Gregory |  | Australia | + |
| BEO | Lake Macquarie |  | Australia | + |
| LFP | Lakefield |  | Australia | + |
| LKD | Lakeland Downs |  | Australia | + |
| LDW | Lansdowne |  | Australia | + |
| LST | Launceston |  | Australia |  |
| LUT | Laura |  | Australia | + |
| LUU | Laura |  | Australia | + |
| LVO | Laverton |  | Australia | + |
| WND | Laverton |  | Australia | + |
| LWH | Lawn Hill |  | Australia | + |
| LGH | Leigh Creek |  | Australia | + |
| LER | Leinster |  | Australia |  |
| LNO | Leonora |  | Australia |  |
| LHG | Lightning Ridge |  | Australia |  |
| LIB | Limbunya |  | Australia | + |
| LDC | Lindeman Island |  | Australia | + |
| LSY | Lismore |  | Australia |  |
| LLL | Lissadell |  | Australia | + |
| LZR | Lizard Island |  | Australia | + |
| LOC | Lock |  | Australia | + |
| IRG | Lockhart River |  | Australia |  |
| HAP | Long Island, Australia |  | Australia | + |
| LRE | Longreach |  | Australia |  |
| LDH | Lord Howe Island |  | Australia | + |
| LOA | Lorraine |  | Australia | + |
| LTV | Lotus Vale |  | Australia | + |
| LTP | Lyndhurst |  | Australia | + |
| UBB | Mabuiag Island |  | Australia | + |
| MNW | Macdonald Downs |  | Australia | + |
| MKY | Mackay |  | Australia |  |
| MIZ | Mainoru |  | Australia | + |
| MTL | Maitland |  | Australia | + |
| XMC | Mallacoota |  | Australia | + |
| MQA | Mandora |  | Australia | + |
| MNG | Maningrida |  | Australia |  |
| MJP | Manjimup |  | Australia | + |
| MFP | Manners Creek |  | Australia | + |
| MBB | Marble Bar |  | Australia | + |
| MRG | Mareeba |  | Australia | + |
| MQZ | Margaret River |  | Australia | + |
| MGV | Margaret River Station |  | Australia | + |
| MXD | Marion Downs |  | Australia | + |
| MRP | Marla |  | Australia | + |
| MCY | Maroochydore |  | Australia |  |
| MQE | Marqua |  | Australia | + |
| RRE | Marree |  | Australia | + |
| MBH | Maryborough |  | Australia | + |
| MCV | McArthur River |  | Australia | + |
| MKR | Meekatharra |  | Australia |  |
| KAH | Melbourne |  | Australia | + |
| MBW | Melbourne |  | Australia |  |
| MEL | Melbourne |  | Australia |  |
| MIM | Merimbula |  | Australia |  |
| MLV | Merluna |  | Australia | + |
| RTY | Merty Merty |  | Australia | + |
| MMM | Middlemount |  | Australia | + |
| MQL | Mildura |  | Australia |  |
| WLE | Miles |  | Australia | + |
| SNB | Milikapiti |  | Australia |  |
| MGT | Milingimbi |  | Australia | + |
| MLR | Millicent |  | Australia | + |
| XML | Minlaton |  | Australia | + |
| MIN | Minnipa |  | Australia | + |
| MWY | Miranda Downs |  | Australia | + |
| MTQ | Mitchell, Australia |  | Australia | + |
| MIH | Mitchell Plateau |  | Australia | + |
| MIY | Mittebah |  | Australia | + |
| ONR | Monkira |  | Australia | + |
| MNQ | Monto |  | Australia | + |
| MWT | Moolawatana |  | Australia | + |
| MOO | Moomba |  | Australia | + |
| OOR | Mooraberree |  | Australia | + |
| MOV | Moranbah |  | Australia |  |
| MWB | Morawa |  | Australia | + |
| MRZ | Moree |  | Australia |  |
| OXY | Morney |  | Australia | + |
| ONG | Mornington Island |  | Australia | + |
| MRT | Moroak |  | Australia | + |
| MYA | Moruya |  | Australia |  |
| TGN | Morwell |  | Australia | + |
| MBN | Mount Barnett |  | Australia | + |
| PXH | Mount Eba |  | Australia | + |
| MGB | Mount Gambier |  | Australia |  |
| GPD | Mount Gordon |  | Australia | + |
| GSN | Mount Gunson |  | Australia | + |
| MHU | Mount Hotham |  | Australia |  |
| MHO | Mount House |  | Australia | + |
| ISA | Mount Isa |  | Australia |  |
| WME | Mount Keith |  | Australia | + |
| MMG | Mount Magnet |  | Australia |  |
| MTD | Mount Sanford |  | Australia | + |
| MSF | Mount Swan |  | Australia | + |
| MNV | Mount Valley |  | Australia | + |
| MUQ | Muccan |  | Australia | + |
| DGE | Mudgee |  | Australia | + |
| MUP | Mulga Park |  | Australia | + |
| MVK | Mulka |  | Australia | + |
| MXU | Mullewa |  | Australia | + |
| MNE | Mungeranie |  | Australia | + |
| MYI | Murray Island |  | Australia | + |
| WUI | Murrin Murrin |  | Australia | + |
| MVU | Musgrave |  | Australia | + |
| UTB | Muttaburra |  | Australia | + |
| MYO | Myroodan |  | Australia | + |
| NBH | Nambucca Heads |  | Australia | + |
| NMR | Nappa Merrie |  | Australia | + |
| NPP | Napperby |  | Australia | + |
| NAC | Naracoorte |  | Australia | + |
| NAA | Narrabri |  | Australia |  |
| NRA | Narrandera |  | Australia |  |
| NRG | Narrogin |  | Australia | + |
| QRM | Narromine |  | Australia | + |
| DVR | Nauiyu |  | Australia | + |
| DXD | New Dixie |  | Australia | + |
| ZNE | Newman |  | Australia |  |
| NRY | Newry |  | Australia | + |
| RPM | Ngukurr |  | Australia | + |
| GOV | Nhulunbuy |  | Australia |  |
| NLS | Nicholson |  | Australia | + |
| NKB | Noonkanbah |  | Australia | + |
| NSV | Noosa |  | Australia | + |
| NTN | Normanton |  | Australia |  |
| NSM | Norseman |  | Australia | + |
| SRR | North Stradbroke Island |  | Australia | + |
| NOA | Nowra |  | Australia | + |
| NLL | Nullagine |  | Australia | + |
| NUR | Nullarbor |  | Australia | + |
| NUB | Numbulwar |  | Australia | + |
| UTD | Nutwood Downs |  | Australia | + |
| NYN | Nyngan |  | Australia | + |
| OKY | Oakey |  | Australia |  |
| OBA | Oban, Australia |  | Australia | + |
| OPI | Oenpelli |  | Australia | + |
| OLP | Olympic Dam |  | Australia | + |
| ONS | Onslow |  | Australia | + |
| ODD | Oodnadatta |  | Australia | + |
| FVR | Oombulgurri |  | Australia | + |
| OAG | Orange |  | Australia |  |
| RBS | Orbost |  | Australia | + |
| OKB | Orchid Beach |  | Australia | + |
| ODR | Ord River |  | Australia | + |
| OXO | Orientos |  | Australia | + |
| OSO | Osborne |  | Australia | + |
| OYN | Ouyen |  | Australia | + |
| PMK | Palm Island |  | Australia | + |
| DFP | Palmer, Australia |  | Australia | + |
| PDE | Pandie Pandie |  | Australia | + |
| PBO | Paraburdoo |  | Australia |  |
| PRD | Pardoo |  | Australia | + |
| PKE | Parkes |  | Australia |  |
| PEY | Penong |  | Australia | + |
| PEP | Peppimenarti |  | Australia | + |
| JAD | Perth |  | Australia | + |
| PER | Perth |  | Australia |  |
| PHQ | Phosphate Hill |  | Australia | + |
| GPN | Pirlangimpi |  | Australia | + |
| MBF | Porepunkah |  | Australia | + |
| EDR | Pormpuraaw |  | Australia | + |
| PUG | Port Augusta |  | Australia |  |
| DOX | Port Denison |  | Australia | + |
| PHE | Port Hedland |  | Australia |  |
| PLO | Port Lincoln |  | Australia |  |
| PQQ | Port Macquarie |  | Australia |  |
| PPI | Port Pirie |  | Australia | + |
| PTJ | Portland |  | Australia |  |
| PPP | Proserpine |  | Australia |  |
| BXF | Purnululu |  | Australia | + |
| UEE | Queenstown, Australia |  | Australia | + |
| ULP | Quilpie |  | Australia |  |
| UIR | Quirindi |  | Australia | + |
| RAM | Ramingining |  | Australia | + |
| RVT | Ravensthorpe |  | Australia | + |
| RMK | Renmark |  | Australia | + |
| RCM | Richmond, Australia |  | Australia | + |
| XRH | Richmond, Australia |  | Australia | + |
| ROH | Robinhood |  | Australia | + |
| RRV | Robinson River |  | Australia | + |
| RBC | Robinvale |  | Australia | + |
| ROK | Rockhampton |  | Australia |  |
| RDA | Rockhampton Downs |  | Australia | + |
| RBU | Roebourne |  | Australia | + |
| RKY | Rokeby |  | Australia | + |
| RMA | Roma |  | Australia |  |
| RPB | Roper Bar |  | Australia | + |
| RPV | Roper Valley |  | Australia | + |
| RSB | Roseberth |  | Australia | + |
| RLP | Rosella Plains |  | Australia | + |
| RTS | Rottnest Island |  | Australia | + |
| RHL | Roy Hill |  | Australia | + |
| SBR | Saibai Island |  | Australia | + |
| SXE | Sale |  | Australia | + |
| SRM | Sandringham |  | Australia | + |
| NDS | Sandstone |  | Australia | + |
| NSO | Scone |  | Australia | + |
| SWB | Shaw River |  | Australia | + |
| SGP | Shay Gap |  | Australia | + |
| HAT | Shelburne |  | Australia | + |
| WOL | Shellharbour |  | Australia |  |
| SHT | Shepparton |  | Australia | + |
| WSY | Shute Harbour |  | Australia | + |
| SSP | Silver Plains |  | Australia | + |
| SIX | Singleton |  | Australia | + |
| SHU | Smith Point |  | Australia | + |
| SIO | Smithton |  | Australia | + |
| ZGL | South Galway |  | Australia | + |
| GBL | South Goulburn Island |  | Australia | + |
| SOI | South Molle Island |  | Australia | + |
| SQC | Southern Cross |  | Australia | + |
| SHQ | Southport |  | Australia | + |
| SCG | Spring Creek |  | Australia | + |
| KSV | Springvale, Australia |  | Australia | + |
| ZVG | Springvale, Australia |  | Australia | + |
| SGO | St George, Australia |  | Australia | + |
| HLS | St Helens |  | Australia | + |
| SNH | Stanthorpe |  | Australia | + |
| SWC | Stawell |  | Australia | + |
| STF | Stephens Island |  | Australia | + |
| SRN | Strahan |  | Australia | + |
| STH | Strathmore |  | Australia | + |
| KBY | Streaky Bay |  | Australia | + |
| SSK | Sturt Creek |  | Australia | + |
| SWH | Swan Hill |  | Australia | + |
| BWU | Sydney |  | Australia | + |
| LBH | Sydney |  | Australia | + |
| RSE | Sydney |  | Australia | + |
| SYD | Sydney |  | Australia |  |
| WSI | Sydney |  | Australia |  |
| TBL | Tableland |  | Australia | + |
| TMW | Tamworth |  | Australia |  |
| TXR | Tanbar |  | Australia | + |
| TAN | Tangalooma |  | Australia | + |
| XTR | Tara |  | Australia | + |
| TAQ | Tarcoola |  | Australia | + |
| TRO | Taree |  | Australia | + |
| XTO | Taroom |  | Australia | + |
| TEF | Telfer |  | Australia | + |
| TEM | Temora |  | Australia | + |
| TCA | Tennant Creek |  | Australia |  |
| XTG | Thargomindah |  | Australia |  |
| GTS | The Granites |  | Australia | + |
| TDN | Theda |  | Australia | + |
| TDR | Theodore |  | Australia | + |
| TYG | Thylungra |  | Australia | + |
| TYB | Tibooburra |  | Australia | + |
| TBK | Timber Creek |  | Australia | + |
| TYP | Tobermorey |  | Australia | + |
| TCW | Tocumwal |  | Australia | + |
| TPR | Tom Price |  | Australia | + |
| TWB | Toowoomba |  | Australia | + |
| WTB | Toowoomba |  | Australia |  |
| TWP | Torwood |  | Australia | + |
| TSV | Townsville |  | Australia |  |
| TQP | Trepell |  | Australia | + |
| TUM | Tumut |  | Australia | + |
| TKY | Turkey Creek |  | Australia | + |
| UDA | Undara |  | Australia | + |
| USL | Useless Loop |  | Australia | + |
| VNR | Vanrook |  | Australia | + |
| VCD | Victoria River |  | Australia | + |
| PKT | Wadeye |  | Australia | + |
| WGA | Wagga Wagga |  | Australia |  |
| WLC | Walcha |  | Australia | + |
| WGE | Walgett |  | Australia |  |
| WLA | Wallal Downs |  | Australia | + |
| MFL | Wando Vale |  | Australia | + |
| WGT | Wangaratta |  | Australia | + |
| CXQ | Wangkat Jungka |  | Australia | + |
| SYU | Warraber Island |  | Australia | + |
| WKB | Warracknabeal |  | Australia | + |
| WRW | Warrawagine |  | Australia | + |
| WMB | Warrnambool |  | Australia | + |
| WAZ | Warwick |  | Australia | + |
| WLO | Waterloo, Australia |  | Australia | + |
| WAU | Wauchope |  | Australia | + |
| WAV | Wave Hill |  | Australia | + |
| WEW | Wee Waa |  | Australia | + |
| WEI | Weipa |  | Australia |  |
| WHL | Welshpool |  | Australia | + |
| WLP | West Angelas |  | Australia | + |
| WWY | West Wyalong |  | Australia | + |
| DDI | Whitsundays |  | Australia | + |
| WYA | Whyalla |  | Australia |  |
| WIO | Wilcannia |  | Australia | + |
| NTL | Williamtown |  | Australia |  |
| WUN | Wiluna |  | Australia |  |
| WRN | Windarling |  | Australia | + |
| WNR | Windorah |  | Australia |  |
| WIN | Winton |  | Australia |  |
| GYB | Wodgina |  | Australia | + |
| WLL | Wollogorang |  | Australia | + |
| WDI | Wondai |  | Australia | + |
| WON | Wondoola |  | Australia | + |
| WWI | Woodie Woodie |  | Australia | + |
| UMR | Woomera |  | Australia | + |
| WPK | Wrotham Park |  | Australia | + |
| WUD | Wudinna |  | Australia | + |
| WYN | Wyndham |  | Australia | + |
| RTP | Yagoonya |  | Australia | + |
| KYI | Yalata |  | Australia | + |
| YLG | Yalgoo |  | Australia | + |
| XMY | Yam Island |  | Australia | + |
| KYF | Yeelirrie |  | Australia | + |
| OKR | Yorke Island |  | Australia | + |
| ORR | Yorketown |  | Australia | + |
| NGA | Young |  | Australia | + |
| YUE | Yuendumu |  | Australia | + |
| AYQ | Yulara |  | Australia |  |
| GRZ | Graz |  | Austria |  |
| HOH | Hohenems |  | Austria | + |
| INN | Innsbruck |  | Austria |  |
| KLU | Klagenfurt am Wörthersee |  | Austria |  |
| LNZ | Linz |  | Austria |  |
| SZG | Salzburg |  | Austria |  |
| ANT | Sankt Anton |  | Austria | + |
| VIE | Vienna | Vienne | Austria |  |
| GYD | Baku | Bakou | Azerbaijan |  |
| ZXT | Baku | Bakou | Azerbaijan | + |
| FZL | Fuzuli |  | Azerbaijan | + |
| GBB | Gabala |  | Azerbaijan | + |
| GNJ | Ganja | Gandja | Azerbaijan | + |
| LHL | Lachin |  | Azerbaijan | + |
| LLK | Lankaran |  | Azerbaijan | + |
| NAJ | Nakhchivan | Nakhitchevan | Azerbaijan | + |
| YLV | Yevlakh |  | Azerbaijan | + |
| ZZE | Zangilan |  | Azerbaijan | + |
| ZTU | Zaqatala |  | Azerbaijan | + |
| TZN | Andros |  | Bahamas |  |
| SAQ | Andros Island |  | Bahamas |  |
| ASD | Andros Town |  | Bahamas |  |
| ATC | Arthur's Town |  | Bahamas |  |
| NSB | Bimini |  | Bahamas | + |
| CXY | Cat Cay |  | Bahamas | + |
| TBI | Cat Island |  | Bahamas |  |
| CCZ | Chub Cay |  | Bahamas |  |
| CRI | Colonel Hill |  | Bahamas |  |
| LGI | Deadman's Cay |  | Bahamas |  |
| DCT | Duncan Town |  | Bahamas | + |
| ELH | Eleuthera |  | Bahamas |  |
| GGT | Exuma |  | Bahamas |  |
| FPO | Freeport |  | Bahamas |  |
| GHB | Governor's Harbour |  | Bahamas |  |
| GHC | Great Harbour Cay |  | Bahamas | + |
| MAY | Mangrove Cay |  | Bahamas | + |
| MHH | Marsh Harbour |  | Bahamas |  |
| IGA | Matthew Town |  | Bahamas |  |
| MYG | Mayaguana |  | Bahamas |  |
| NAS | Nassau |  | Bahamas |  |
| NMC | Normans Cay |  | Bahamas | + |
| PWN | Pitts Town |  | Bahamas | + |
| RSD | Rock Sound |  | Bahamas |  |
| RCY | Rum Cay |  | Bahamas | + |
| ZSA | San Salvador |  | Bahamas |  |
| BIM | South Bimini |  | Bahamas |  |
| AXP | Spring Point |  | Bahamas |  |
| TYM | Staniel Cay |  | Bahamas | + |
| SML | Stella Maris |  | Bahamas |  |
| TCB | Treasure Cay |  | Bahamas |  |
| WKR | Walkers Cay |  | Bahamas | + |
| WTD | West End |  | Bahamas | + |
| BAH | Bahrain | Bahreïn | Bahrain |  |
| BZL | Barisal |  | Bangladesh | + |
| CGP | Chattogram |  | Bangladesh | + |
| CLA | Comilla |  | Bangladesh | + |
| CXB | Cox's Bazar |  | Bangladesh | + |
| DAC | Dhaka |  | Bangladesh |  |
| IRD | Ishurdi |  | Bangladesh | + |
| JSR | Jashore |  | Bangladesh | + |
| RJH | Rajshahi |  | Bangladesh | + |
| SPD | Saidpur |  | Bangladesh | + |
| ZHM | Shamshernagar |  | Bangladesh | + |
| ZYL | Sylhet |  | Bangladesh | + |
| TKR | Thakurgaon |  | Bangladesh | + |
| BGI | Barbados | Barbade | Barbados |  |
| BQT | Brest, Belarus |  | Belarus | + |
| GME | Gomel |  | Belarus | + |
| GNA | Hrodna |  | Belarus | + |
| MSQ | Minsk |  | Belarus | + |
| MVQ | Mogilev |  | Belarus | + |
| TXC | Orsha |  | Belarus | + |
| VTB | Vitebsk |  | Belarus | + |
| ANR | Antwerp |  | Belgium |  |
| BRU | Brussels | Bruxelles | Belgium |  |
| CRL | Charleroi |  | Belgium |  |
| GNE | Gent |  | Belgium | + |
| LGG | Liège |  | Belgium |  |
| OST | Oostende |  | Belgium |  |
| KJK | Wevelgem |  | Belgium | + |
| OBL | Zoersel |  | Belgium | + |
| BZE | Belize City | Belize | Belize |  |
| TZA | Belize City | Belize | Belize | + |
| BCV | Belmopan |  | Belize | + |
| BGK | Big Creek |  | Belize | + |
| CUK | Caye Caulker |  | Belize | + |
| CYC | Caye Chapel |  | Belize | + |
| CZH | Corozal, Belize |  | Belize | + |
| DGA | Dangriga |  | Belize | + |
| MDB | Hope Creek |  | Belize | + |
| INB | Independence |  | Belize | + |
| CYD | Maya Flats |  | Belize | + |
| ORZ | Orange Walk |  | Belize | + |
| PLJ | Placencia |  | Belize | + |
| PND | Punta Gorda, Belize |  | Belize | + |
| SPR | San Pedro, Belize |  | Belize | + |
| STU | Santa Cruz, Belize |  | Belize | + |
| SJX | Sarteneja |  | Belize | + |
| SVK | Silver Creek |  | Belize | + |
| MZE | Spanish Lookout |  | Belize | + |
| SQS | Spanish Lookout |  | Belize | + |
| COO | Cotonou |  | Benin | + |
| DJA | Djougou |  | Benin | + |
| KDC | Kandi |  | Benin | + |
| NAE | Natitingou |  | Benin | + |
| PKO | Parakou |  | Benin | + |
| SVF | Savé |  | Benin | + |
| BDA | Bermuda | Bermudes | Bermuda |  |
| GLU | Gelephu |  | Bhutan | + |
| BUT | Jakar |  | Bhutan | + |
| PBH | Paro |  | Bhutan | + |
| YON | Yongphulla |  | Bhutan | + |
| APB | Apolo |  | Bolivia | + |
| ASC | Ascensión de Guarayos |  | Bolivia | + |
| BVL | Baures |  | Bolivia |  |
| BJO | Bermejo |  | Bolivia | + |
| CAM | Camiri |  | Bolivia | + |
| CCA | Chimoré |  | Bolivia | + |
| CIJ | Cobija |  | Bolivia |  |
| CBB | Cochabamba |  | Bolivia |  |
| CEP | Concepción, Bolivia |  | Bolivia | + |
| MHW | El Bañado |  | Bolivia | + |
| GYA | Guayaramerin | Guayaramerín | Bolivia |  |
| BVK | Itenes |  | Bolivia | + |
| LPB | La Paz |  | Bolivia |  |
| MGD | Magdalena |  | Bolivia | + |
| ORU | Oruro |  | Bolivia | + |
| POI | Potosi | Potosí | Bolivia |  |
| PUR | Puerto Rico, Bolivia |  | Bolivia | + |
| PSZ | Puerto Suárez |  | Bolivia | + |
| REY | Reyes |  | Bolivia | + |
| RIB | Riberalta |  | Bolivia |  |
| RBO | Roboré |  | Bolivia | + |
| RBQ | Rurrenabaque |  | Bolivia | + |
| SRJ | San Borja |  | Bolivia | + |
| SNM | San Ignacio de Moxos |  | Bolivia | + |
| SNG | San Ignacio de Velasco |  | Bolivia | + |
| SJV | San Javier |  | Bolivia | + |
| SJB | San Joaquín |  | Bolivia | + |
| SJS | San José de Chiquitos |  | Bolivia | + |
| MQK | San Matías |  | Bolivia | + |
| SRD | San Ramón |  | Bolivia | + |
| SBL | Santa Ana del Yacuma |  | Bolivia | + |
| SRZ | Santa Cruz |  | Bolivia |  |
| VVI | Santa Cruz de la Sierra |  | Bolivia |  |
| SRB | Santa Rosa, Bolivia |  | Bolivia | + |
| SRE | Sucre |  | Bolivia |  |
| TJA | Tarija |  | Bolivia |  |
| TDD | Trinidad |  | Bolivia |  |
| UYU | Uyuni |  | Bolivia |  |
| VAH | Vallegrande |  | Bolivia | + |
| VLM | Villamontes |  | Bolivia | + |
| BYC | Yacuíba |  | Bolivia | + |
| BNX | Banja Luka |  | Bosnia and Herzegovina | + |
| OMO | Mostar |  | Bosnia and Herzegovina | + |
| SJJ | Sarajevo |  | Bosnia and Herzegovina |  |
| TZL | Tuzla |  | Bosnia and Herzegovina | + |
| FRW | Francistown |  | Botswana | + |
| GBE | Gaborone |  | Botswana |  |
| GNZ | Ghanzi |  | Botswana | + |
| HUK | Hukuntsi |  | Botswana | + |
| JWA | Jwaneng |  | Botswana | + |
| BBK | Kasane |  | Botswana | + |
| KHW | Khwai River |  | Botswana | + |
| MUB | Maun |  | Botswana | + |
| ORP | Orapa |  | Botswana | + |
| SVT | Savuti |  | Botswana | + |
| PKW | Selebi Phikwe |  | Botswana | + |
| SWX | Shakawe |  | Botswana | + |
| SXN | Sua Pan |  | Botswana | + |
| TBY | Tshabong |  | Botswana | + |
| TLD | Tuli |  | Botswana | + |
| GGB | Água Boa |  | Brazil | + |
| ALQ | Alegrete |  | Brazil | + |
| ALT | Alenquer |  | Brazil | + |
| GGF | Almeirim |  | Brazil | + |
| AMJ | Almenara |  | Brazil | + |
| AFL | Alta Floresta |  | Brazil |  |
| ATM | Altamira |  | Brazil |  |
| APY | Alto Parnaíba |  | Brazil | + |
| APS | Anápolis |  | Brazil | + |
| GDR | Angra dos Reis |  | Brazil | + |
| APU | Apucarana |  | Brazil | + |
| IUP | Apuí |  | Brazil | + |
| AJU | Aracaju |  | Brazil |  |
| ARX | Aracati |  | Brazil | + |
| ARU | Araçatuba |  | Brazil |  |
| AIY | Araçuaí |  | Brazil | + |
| ARS | Aragarças |  | Brazil | + |
| AUX | Araguaína |  | Brazil |  |
| APQ | Arapiraca |  | Brazil | + |
| APX | Arapongas |  | Brazil | + |
| AQA | Araraquara |  | Brazil |  |
| JAW | Araripina |  | Brazil | + |
| AAX | Araxá |  | Brazil |  |
| AIR | Aripuanã |  | Brazil | + |
| AQM | Ariquemes |  | Brazil | + |
| AAI | Arraias |  | Brazil | + |
| ZFU | Arujá |  | Brazil | + |
| AIF | Assis |  | Brazil | + |
| BGX | Bagé |  | Brazil | + |
| BSS | Balsas |  | Brazil | + |
| BAZ | Barcelos |  | Brazil | + |
| BQQ | Barra, Brazil |  | Brazil | + |
| BDC | Barra do Corda |  | Brazil | + |
| BPG | Barra do Garças |  | Brazil | + |
| BRA | Barreiras |  | Brazil | + |
| BRB | Barreirinhas |  | Brazil | + |
| BAT | Barretos |  | Brazil | + |
| JTC | Bauru |  | Brazil |  |
| BEL | Belém |  | Brazil |  |
| BVM | Belmonte |  | Brazil | + |
| CNF | Belo Horizonte |  | Brazil |  |
| PLU | Belo Horizonte |  | Brazil | + |
| BGV | Bento Gonçalves |  | Brazil | + |
| BNU | Blumenau |  | Brazil | + |
| BVB | Boa Vista |  | Brazil |  |
| BCR | Boca do Acre |  | Brazil | + |
| PBA | Boipeba |  | Brazil | + |
| LAZ | Bom Jesus da Lapa |  | Brazil | + |
| BYO | Bonito |  | Brazil | + |
| RBB | Borba |  | Brazil | + |
| BJP | Bragança Paulista |  | Brazil | + |
| BSB | Brasília |  | Brazil |  |
| BVS | Breves |  | Brazil | + |
| BMS | Brumado |  | Brazil | + |
| BZC | Búzios |  | Brazil | + |
| CFB | Cabo Frio |  | Brazil | + |
| CFC | Caçador |  | Brazil | + |
| CCX | Cáceres |  | Brazil | + |
| QDB | Cachoeira do Sul |  | Brazil | + |
| CDI | Cachoeiro do Itapemirim |  | Brazil | + |
| OAL | Cacoal |  | Brazil | + |
| CJZ | Cajazeiras |  | Brazil | + |
| CLV | Caldas Novas |  | Brazil | + |
| CMT | Cametá |  | Brazil | + |
| CMC | Camocim |  | Brazil | + |
| CPV | Campina Grande |  | Brazil |  |
| VCP | Campinas |  | Brazil |  |
| CGR | Campo Grande |  | Brazil |  |
| CBW | Campo Mourão |  | Brazil | + |
| CAW | Campos dos Goytacazes |  | Brazil |  |
| CQA | Canarana |  | Brazil | + |
| CNV | Canavieiras |  | Brazil | + |
| CEL | Canela |  | Brazil | + |
| CAF | Carauari |  | Brazil | + |
| CRQ | Caravelas |  | Brazil | + |
| CLN | Carolina |  | Brazil | + |
| CAU | Caruaru |  | Brazil | + |
| CTP | Carutapera |  | Brazil | + |
| CAC | Cascavel |  | Brazil |  |
| CSS | Cassilândia |  | Brazil | + |
| TLZ | Catalão |  | Brazil | + |
| CXJ | Caxias do Sul |  | Brazil |  |
| XAP | Chapecó |  | Brazil |  |
| GGH | Cianorte |  | Brazil | + |
| CIZ | Coari |  | Brazil | + |
| QCH | Colatina |  | Brazil | + |
| CDJ | Conceição do Araguaia |  | Brazil | + |
| CCI | Concórdia, Brazil |  | Brazil | + |
| CFO | Confresa |  | Brazil | + |
| CKO | Cornélio Procópio |  | Brazil | + |
| EEA | Correia Pinto |  | Brazil | + |
| CMG | Corumbá |  | Brazil |  |
| CQS | Costa Marques |  | Brazil | + |
| OTT | Cotriguaçu |  | Brazil | + |
| JCS | Crateús |  | Brazil | + |
| CCM | Criciúma |  | Brazil |  |
| IDO | Cristalândia |  | Brazil | + |
| JJD | Cruz |  | Brazil |  |
| CZB | Cruz Alta |  | Brazil | + |
| CZS | Cruzeiro do Sul |  | Brazil |  |
| CGB | Cuiabá |  | Brazil |  |
| BFH | Curitiba |  | Brazil | + |
| CWB | Curitiba |  | Brazil |  |
| QCP | Currais Novos |  | Brazil | + |
| CPU | Cururupu |  | Brazil | + |
| DTI | Diamantina |  | Brazil | + |
| DMT | Diamantino |  | Brazil | + |
| DNO | Dianópolis |  | Brazil | + |
| DIQ | Divinópolis |  | Brazil | + |
| DOU | Dourados |  | Brazil | + |
| ERN | Eirunepé |  | Brazil | + |
| ERM | Erechim |  | Brazil | + |
| FEJ | Feijó |  | Brazil | + |
| FEC | Feira de Santana |  | Brazil |  |
| FEN | Fernando de Noronha |  | Brazil |  |
| FLB | Floriano |  | Brazil | + |
| FLN | Florianópolis |  | Brazil |  |
| FBA | Fonte Boa |  | Brazil | + |
| FOR | Fortaleza |  | Brazil |  |
| IGU | Foz do Iguaçu |  | Brazil |  |
| FRC | Franca |  | Brazil | + |
| FBE | Francisco Beltrão |  | Brazil | + |
| QGP | Garanhuns |  | Brazil | + |
| GYN | Goiânia |  | Brazil |  |
| GVR | Governador Valadares |  | Brazil |  |
| GCV | Gravatai |  | Brazil | + |
| GDP | Guadalupe |  | Brazil | + |
| GGJ | Guaíra |  | Brazil | + |
| GJM | Guajará-Mirim |  | Brazil | + |
| GNM | Guanambi |  | Brazil | + |
| GUZ | Guarapari |  | Brazil | + |
| GPB | Guarapuava |  | Brazil | + |
| GUJ | Guaratinguetá |  | Brazil | + |
| SSZ | Guarujá |  | Brazil | + |
| GMS | Guimarães |  | Brazil | + |
| GRP | Gurupi |  | Brazil | + |
| HRZ | Horizontina |  | Brazil | + |
| HUW | Humaitá |  | Brazil | + |
| QIG | Iguatu |  | Brazil | + |
| IJU | Ijuí |  | Brazil | + |
| IOS | Ilhéus |  | Brazil |  |
| IMP | Imperatriz |  | Brazil |  |
| IPN | Ipatinga |  | Brazil |  |
| IPU | Ipiaú |  | Brazil | + |
| IRE | Irecê |  | Brazil | + |
| ITN | Itabuna |  | Brazil | + |
| ITA | Itacoatiara |  | Brazil | + |
| ITB | Itaituba |  | Brazil |  |
| ITJ | Itajaí |  | Brazil | + |
| ITI | Itambacuri |  | Brazil | + |
| JTN | Itanhaém |  | Brazil | + |
| ITP | Itaperuna |  | Brazil | + |
| QIT | Itapetinga |  | Brazil | + |
| ITQ | Itaqui |  | Brazil | + |
| ITE | Ituberá |  | Brazil | + |
| ITR | Itumbiara |  | Brazil | + |
| JCR | Jacareacanga |  | Brazil | + |
| JCM | Jacobina |  | Brazil | + |
| JJG | Jaguaruna |  | Brazil | + |
| JLS | Jales |  | Brazil | + |
| JNA | Januária |  | Brazil | + |
| JTI | Jataí |  | Brazil | + |
| JEQ | Jequié |  | Brazil | + |
| JPR | Ji-Paraná |  | Brazil | + |
| JCB | Joaçaba |  | Brazil | + |
| JPA | João Pessoa |  | Brazil |  |
| JOI | Joinville |  | Brazil |  |
| JUA | Juara |  | Brazil | + |
| JDO | Juazeiro do Norte |  | Brazil | + |
| JIA | Juína |  | Brazil | + |
| IZA | Juiz de Fora |  | Brazil |  |
| JDF | Juiz de Fora |  | Brazil |  |
| QDV | Jundiaí |  | Brazil | + |
| JRN | Juruena |  | Brazil | + |
| JRT | Juruti |  | Brazil | + |
| LBR | Lábrea |  | Brazil | + |
| LAJ | Lages |  | Brazil |  |
| VRZ | Lavras |  | Brazil | + |
| LEC | Lençóis |  | Brazil | + |
| LEP | Leopoldina |  | Brazil | + |
| LHN | Linhares |  | Brazil | + |
| LIP | Lins |  | Brazil | + |
| LDB | Londrina |  | Brazil |  |
| LOI | Lontras |  | Brazil | + |
| LVR | Lucas do Rio Verde |  | Brazil | + |
| MEA | Macaé |  | Brazil | + |
| MCP | Macapá |  | Brazil |  |
| MCZ | Maceió |  | Brazil |  |
| MAO | Manaus |  | Brazil |  |
| PLL | Manaus |  | Brazil | + |
| JMA | Manhuaçu |  | Brazil | + |
| MNX | Manicoré |  | Brazil |  |
| MAB | Marabá |  | Brazil |  |
| MUU | Maraú, Brazil |  | Brazil | + |
| JMR | Maricá |  | Brazil | + |
| MII | Marília |  | Brazil |  |
| MGF | Maringá |  | Brazil |  |
| MBK | Matupá |  | Brazil | + |
| MBZ | Maués |  | Brazil | + |
| MQH | Minaçu |  | Brazil | + |
| MTE | Monte Alegre |  | Brazil | + |
| MEU | Monte Dourado |  | Brazil | + |
| QGF | Montenegro, Brazil |  | Brazil | + |
| MOC | Montes Claros |  | Brazil |  |
| MXQ | Morro de São Paulo |  | Brazil | + |
| MVF | Mossoró |  | Brazil |  |
| CHD | Mucugê |  | Brazil | + |
| MVS | Mucuri |  | Brazil | + |
| NNU | Nanuque |  | Brazil | + |
| NAT | Natal |  | Brazil |  |
| NVT | Navegantes |  | Brazil |  |
| NQL | Niquelândia |  | Brazil | + |
| NVM | Nova Mutum |  | Brazil | + |
| NOK | Nova Xavantina |  | Brazil | + |
| NVP | Novo Aripuanã |  | Brazil | + |
| QHV | Novo Hamburgo |  | Brazil | + |
| NPR | Novo Progresso |  | Brazil | + |
| OBI | Óbidos |  | Brazil | + |
| OYK | Oiapoque |  | Brazil | + |
| ORX | Oriximiná |  | Brazil | + |
| TMT | Oriximiná |  | Brazil |  |
| OIA | Ourilândia do Norte |  | Brazil | + |
| OUS | Ourinhos |  | Brazil | + |
| PMW | Palmas |  | Brazil |  |
| PYT | Paracatu |  | Brazil | + |
| JPE | Paragominas |  | Brazil | + |
| PNG | Paranaguá |  | Brazil | + |
| PBB | Paranaíba |  | Brazil | + |
| PVI | Paranavaí |  | Brazil | + |
| JPY | Paraty |  | Brazil | + |
| CKS | Parauapebas |  | Brazil |  |
| PIN | Parintins |  | Brazil | + |
| PHB | Parnaíba |  | Brazil |  |
| PFB | Passo Fundo |  | Brazil |  |
| PSW | Passos |  | Brazil | + |
| PTO | Pato Branco |  | Brazil | + |
| JPO | Patos |  | Brazil | + |
| POJ | Patos de Minas |  | Brazil | + |
| PAV | Paulo Afonso |  | Brazil |  |
| PET | Pelotas |  | Brazil |  |
| PNZ | Petrolina |  | Brazil |  |
| PCS | Picos |  | Brazil | + |
| PBQ | Pimenta Bueno |  | Brazil | + |
| PHI | Pinheiro |  | Brazil | + |
| PIV | Pirapora |  | Brazil | + |
| POO | Poços de Caldas |  | Brazil | + |
| PGZ | Ponta Grossa |  | Brazil |  |
| PMG | Ponta Porã |  | Brazil |  |
| LCB | Pontes e Lacerda |  | Brazil | + |
| POA | Porto Alegre |  | Brazil |  |
| PBX | Porto Alegre do Norte |  | Brazil | + |
| PTQ | Porto de Moz |  | Brazil | + |
| PNB | Porto Nacional |  | Brazil | + |
| BPS | Porto Seguro |  | Brazil |  |
| PVH | Porto Velho |  | Brazil |  |
| PPY | Pouso Alegre |  | Brazil | + |
| PDF | Prado |  | Brazil | + |
| PDR | Presidente Dutra |  | Brazil | + |
| PPB | Presidente Prudente |  | Brazil |  |
| REC | Recife |  | Brazil |  |
| RDC | Redenção |  | Brazil | + |
| REZ | Resende |  | Brazil | + |
| RAO | Ribeirão Preto |  | Brazil |  |
| RBR | Rio Branco |  | Brazil |  |
| RRJ | Rio de Janeiro |  | Brazil |  |
| SNZ | Rio de Janeiro |  | Brazil | + |
| GIG | Rio de Janeiro · Galeão |  | Brazil |  |
| SDU | Rio de Janeiro · Santos Dumont | Rio de Janeiro · Santos-Dumont | Brazil |  |
| RIG | Rio Grande, Brazil |  | Brazil | + |
| RVD | Rio Verde |  | Brazil | + |
| ROO | Rondonópolis |  | Brazil |  |
| IAL | Salinas, Brazil |  | Brazil | + |
| OPP | Salinópolis |  | Brazil | + |
| SSA | Salvador |  | Brazil |  |
| CSU | Santa Cruz do Sul |  | Brazil | + |
| SFV | Santa Fé do Sul |  | Brazil | + |
| IRZ | Santa Isabel do Rio Negro |  | Brazil | + |
| RIA | Santa Maria |  | Brazil |  |
| SRA | Santa Rosa, Brazil |  | Brazil | + |
| CTQ | Santa Vitória do Palmar |  | Brazil | + |
| CMP | Santana do Araguaia |  | Brazil | + |
| STM | Santarém |  | Brazil |  |
| GEL | Santo Ângelo |  | Brazil |  |
| IPG | Santo Antônio do Içá |  | Brazil | + |
| JSB | São Benedito |  | Brazil | + |
| JBS | São Borja |  | Brazil | + |
| QSC | São Carlos |  | Brazil | + |
| SXO | São Félix do Araguaia |  | Brazil | + |
| SXX | São Félix do Xingu |  | Brazil | + |
| SJL | São Gabriel da Cachoeira |  | Brazil |  |
| JDR | São João del Rei |  | Brazil | + |
| SJP | São José do Rio Preto |  | Brazil |  |
| SJK | São José dos Campos |  | Brazil |  |
| SSO | São Lourenço |  | Brazil | + |
| SQY | São Lourenço do Sul |  | Brazil | + |
| SLZ | São Luís |  | Brazil |  |
| SBJ | São Mateus |  | Brazil | + |
| SQM | São Miguel do Araguaia |  | Brazil | + |
| SQX | São Miguel do Oeste |  | Brazil | + |
| RTE | São Paulo |  | Brazil | + |
| CGH | São Paulo · Congonhas |  | Brazil |  |
| OLC | São Paulo de Olivença |  | Brazil | + |
| GRU | São Paulo · Guarulhos |  | Brazil |  |
| NSR | São Raimundo Nonato |  | Brazil | + |
| JHF | São Roque |  | Brazil | + |
| AZL | Sapezal |  | Brazil | + |
| ZMD | Sena Madureira |  | Brazil | + |
| SET | Serra Talhada |  | Brazil | + |
| OPS | Sinop, Brazil |  | Brazil | + |
| JSO | Sobral |  | Brazil |  |
| SOD | Sorocaba |  | Brazil | + |
| SMT | Sorriso |  | Brazil | + |
| SFK | Soure |  | Brazil | + |
| TBT | Tabatinga |  | Brazil |  |
| TGQ | Tangará da Serra |  | Brazil | + |
| TRQ | Tarauacá |  | Brazil | + |
| JTA | Tauá |  | Brazil | + |
| TFF | Tefé |  | Brazil |  |
| TXF | Teixeira de Freitas |  | Brazil | + |
| TEC | Telêmaco Borba |  | Brazil | + |
| TFL | Teófilo Otoni |  | Brazil | + |
| THE | Teresina |  | Brazil |  |
| TOW | Toledo, Brazil |  | Brazil | + |
| TSQ | Torres |  | Brazil | + |
| TJL | Três Lagoas |  | Brazil | + |
| TUR | Tucuruí |  | Brazil |  |
| UBT | Ubatuba |  | Brazil | + |
| UBA | Uberaba |  | Brazil |  |
| UDI | Uberlândia |  | Brazil |  |
| UMU | Umuarama |  | Brazil | + |
| UNA | Una |  | Brazil | + |
| UVI | União da Vitória |  | Brazil | + |
| RPU | Urucu |  | Brazil | + |
| URG | Uruguaiana |  | Brazil |  |
| VCC | Vacaria |  | Brazil | + |
| VAL | Valença |  | Brazil | + |
| VAG | Varginha |  | Brazil | + |
| VIA | Videira |  | Brazil | + |
| MTG | Vila Bela da Santíssima Trindade |  | Brazil | + |
| VLP | Vila Rica |  | Brazil | + |
| BVH | Vilhena |  | Brazil |  |
| VIX | Vitória |  | Brazil |  |
| VDC | Vitória da Conquista |  | Brazil |  |
| VOT | Votuporanga |  | Brazil | + |
| AXE | Xanxerê |  | Brazil | + |
| XIG | Xinguara |  | Brazil | + |
| NKW | Diego Garcia |  | British Indian Ocean Territory | + |
| NGD | Anegada |  | British Virgin Islands | + |
| EIS | Tortola |  | British Virgin Islands |  |
| RAD | Tortola |  | British Virgin Islands | + |
| TOV | Tortola |  | British Virgin Islands | + |
| VIJ | Virgin Gorda |  | British Virgin Islands | + |
| BWN | Bandar Seri Begawan |  | Brunei |  |
| KUB | Seria |  | Brunei | + |
| JAM | Bezmer |  | Bulgaria | + |
| BOJ | Burgas | Bourgas | Bulgaria |  |
| GOZ | Gorna Oryahovitsa |  | Bulgaria | + |
| PDV | Plovdiv |  | Bulgaria | + |
| ROU | Shtraklevo |  | Bulgaria | + |
| SOF | Sofia |  | Bulgaria |  |
| VAR | Varna |  | Bulgaria | + |
| XAR | Aribinda |  | Burkina Faso | + |
| ARL | Arly |  | Burkina Faso | + |
| BNR | Banfora |  | Burkina Faso | + |
| BOY | Bobo Dioulasso |  | Burkina Faso | + |
| XBG | Bogande |  | Burkina Faso | + |
| XBO | Boulsa |  | Burkina Faso | + |
| DGU | Dedougou |  | Burkina Faso | + |
| DIP | Diapaga |  | Burkina Faso | + |
| XDE | Diebougou |  | Burkina Faso | + |
| XDJ | Djibo |  | Burkina Faso | + |
| DOR | Dori |  | Burkina Faso | + |
| FNG | Fada N'gourma |  | Burkina Faso | + |
| XGA | Gaoua |  | Burkina Faso | + |
| XGG | Gorom-Gorom |  | Burkina Faso | + |
| XKA | Kantchari |  | Burkina Faso | + |
| XKY | Kaya |  | Burkina Faso | + |
| XLU | Leo |  | Burkina Faso | + |
| XNU | Nouna |  | Burkina Faso | + |
| OUA | Ouagadougou |  | Burkina Faso | + |
| OUG | Ouahigouya |  | Burkina Faso | + |
| XPA | Pama |  | Burkina Faso | + |
| PUP | Pô |  | Burkina Faso | + |
| XSE | Sebba |  | Burkina Faso | + |
| TMQ | Tambao |  | Burkina Faso | + |
| TEG | Tenkodogo |  | Burkina Faso | + |
| TUQ | Tougan |  | Burkina Faso | + |
| XZA | Zabré |  | Burkina Faso | + |
| BJM | Bujumbura |  | Burundi | + |
| GID | Gitega |  | Burundi | + |
| KRE | Kirundo |  | Burundi | + |
| BBM | Battambang |  | Cambodia | + |
| DSY | Dara Sakor |  | Cambodia | + |
| KKZ | Koh Kong |  | Cambodia | + |
| KZD | Krakor |  | Cambodia | + |
| KTI | Phnom Penh |  | Cambodia | + |
| PNH | Phnom Penh |  | Cambodia | + |
| RBE | Ratanakiri |  | Cambodia | + |
| MWV | Sen Monorom |  | Cambodia | + |
| SAI | Siem Reap |  | Cambodia | + |
| KOS | Sihanoukville |  | Cambodia | + |
| OMY | Tbeng Meanchey |  | Cambodia | + |
| BFX | Bafoussam |  | Cameroon | + |
| BLC | Bali, Cameroon |  | Cameroon | + |
| BPC | Bamenda |  | Cameroon | + |
| OUR | Batouri |  | Cameroon | + |
| BTA | Bertoua |  | Cameroon | + |
| DLA | Douala |  | Cameroon | + |
| DSC | Dschang |  | Cameroon | + |
| EBW | Ebolowa |  | Cameroon | + |
| FOM | Foumban |  | Cameroon | + |
| GOU | Garoua |  | Cameroon | + |
| KLE | Kaélé |  | Cameroon | + |
| KBI | Kribi |  | Cameroon | + |
| MMF | Mamfe |  | Cameroon | + |
| MVR | Maroua |  | Cameroon | + |
| NGE | N'gaoundéré |  | Cameroon | + |
| TKC | Tiko |  | Cameroon | + |
| GXX | Yagoua |  | Cameroon | + |
| NSI | Yaoundé |  | Cameroon | + |
| YAO | Yaoundé |  | Cameroon | + |
| ZMH | 108 Mile |  | Canada | + |
| YXX | Abbotsford |  | Canada |  |
| LAK | Aklavik |  | Canada | + |
| AKV | Akulivik |  | Canada |  |
| YLT | Alert |  | Canada | + |
| YAL | Alert Bay |  | Canada | + |
| YTF | Alma |  | Canada |  |
| YEY | Amos |  | Canada | + |
| YAA | Anahim Lake |  | Canada |  |
| YAX | Angling Lake |  | Canada | + |
| YAB | Arctic Bay |  | Canada | + |
| YYW | Armstrong |  | Canada | + |
| YEK | Arviat |  | Canada |  |
| YIB | Atikokan |  | Canada | + |
| YAT | Attawapiskat |  | Canada | + |
| YPJ | Aupaluk |  | Canada | + |
| YBG | Bagotville |  | Canada |  |
| YBC | Baie-Comeau |  | Canada |  |
| YBJ | Baie-Johan-Beetz |  | Canada | + |
| YBK | Baker Lake |  | Canada |  |
| YBF | Bamfield |  | Canada | + |
| YBA | Banff |  | Canada | + |
| YLK | Barrie |  | Canada | + |
| ZBF | Bathurst, NB |  | Canada | + |
| XBE | Bearskin Lake |  | Canada | + |
| YXQ | Beaver Creek |  | Canada | + |
| YBW | Bedwell Harbour |  | Canada | + |
| YSX | Bella Bella |  | Canada | + |
| ZEL | Bella Bella |  | Canada |  |
| QBC | Bella Coola |  | Canada | + |
| YBV | Berens River |  | Canada | + |
| YRR | Big Bay |  | Canada | + |
| YTL | Big Trout Lake |  | Canada | + |
| YBI | Black Tickle |  | Canada | + |
| YBX | Blanc-Sablon |  | Canada | + |
| YDV | Bloodvein River |  | Canada | + |
| XBB | Blubber Bay |  | Canada | + |
| YBO | Bob Quinn Lake |  | Canada | + |
| YVB | Bonaventure |  | Canada | + |
| YBY | Bonnyville |  | Canada | + |
| YBR | Brandon |  | Canada |  |
| YBT | Brochet |  | Canada | + |
| XBR | Brockville |  | Canada | + |
| ZBM | Bromont |  | Canada | + |
| YGN | Broughton Island |  | Canada | + |
| YVT | Buffalo Narrows |  | Canada | + |
| YBH | Bull Harbour |  | Canada | + |
| YPZ | Burns Lake |  | Canada | + |
| YDB | Burwash Landing |  | Canada | + |
| YKZ | Buttonville |  | Canada |  |
| YZA | Cache Creek |  | Canada | + |
| YYC | Calgary |  | Canada |  |
| YCB | Cambridge Bay | Baie de Cambridge | Canada |  |
| YBL | Campbell River |  | Canada |  |
| YHH | Campbell River |  | Canada | + |
| YRF | Cartwright |  | Canada | + |
| YCG | Castlegar |  | Canada |  |
| YAC | Cat Lake |  | Canada | + |
| YCE | Centralia |  | Canada | + |
| YLD | Chapleau |  | Canada | + |
| YML | Charlevoix |  | Canada | + |
| YCL | Charlo |  | Canada | + |
| YYG | Charlottetown |  | Canada |  |
| YHG | Charlottetown, NL |  | Canada | + |
| XCM | Chatham-Kent |  | Canada | + |
| TIL | Cheadle |  | Canada | + |
| YCS | Chesterfield Inlet |  | Canada | + |
| YCQ | Chetwynd |  | Canada | + |
| YHR | Chevery |  | Canada |  |
| YMT | Chibougamau |  | Canada |  |
| CJH | Chilko Lake |  | Canada | + |
| YCW | Chilliwack |  | Canada | + |
| YKU | Chisasibi |  | Canada |  |
| YYQ | Churchill |  | Canada | + |
| ZUM | Churchill Falls |  | Canada | + |
| YWQ | Chutes-des-Passes |  | Canada | + |
| XCL | Cluff Lake |  | Canada | + |
| YCY | Clyde River |  | Canada | + |
| YCN | Cochrane, ON |  | Canada | + |
| YOD | Cold Lake |  | Canada | + |
| YKC | Collins Bay |  | Canada | + |
| YCK | Colville Lake |  | Canada | + |
| YQQ | Comox |  | Canada |  |
| CFM | Conklin |  | Canada | + |
| YZS | Coral Harbour |  | Canada | + |
| YCC | Cornwall |  | Canada | + |
| YCT | Coronation |  | Canada | + |
| YCF | Cortes Bay |  | Canada | + |
| YCA | Courtenay |  | Canada | + |
| YYM | Cowley |  | Canada | + |
| YXC | Cranbrook |  | Canada |  |
| CFQ | Creston, BC |  | Canada | + |
| YCR | Cross Lake |  | Canada | + |
| YDN | Dauphin |  | Canada | + |
| YDA | Dawson City |  | Canada |  |
| YDQ | Dawson Creek |  | Canada |  |
| YDL | Dease Lake |  | Canada | + |
| YDF | Deer Lake |  | Canada |  |
| YVZ | Deer Lake, ON |  | Canada | + |
| YWJ | Déline |  | Canada | + |
| YDT | Delta |  | Canada | + |
| YRC | Desolation Sound |  | Canada | + |
| DVK | Diavik |  | Canada | + |
| YDG | Digby |  | Canada | + |
| YDO | Dolbeau-Saint-Félicien |  | Canada | + |
| YOE | Donnelly |  | Canada | + |
| DGF | Douglas Lake |  | Canada | + |
| YDC | Drayton Valley |  | Canada | + |
| YHD | Dryden |  | Canada | + |
| DUQ | Duncan, BC |  | Canada | + |
| YXR | Earlton |  | Canada | + |
| ZEM | Eastmain River |  | Canada | + |
| YEB | Echo Bay |  | Canada | + |
| YEG | Edmonton |  | Canada |  |
| YET | Edson |  | Canada | + |
| YOA | Ekati |  | Canada | + |
| YOI | Éléonore |  | Canada | + |
| YEL | Elliot Lake |  | Canada | + |
| YEN | Estevan |  | Canada | + |
| YEU | Eureka, NU |  | Canada | + |
| YCZ | Fairmont Hot Springs |  | Canada | + |
| ZFW | Fairview |  | Canada | + |
| ZFA | Faro, YT |  | Canada | + |
| YFI | Firebag |  | Canada |  |
| YFO | Flin Flon |  | Canada | + |
| ZFD | Fond-du-Lac |  | Canada |  |
| YFG | Fontanges |  | Canada | + |
| YFE | Forestville |  | Canada | + |
| YFA | Fort Albany |  | Canada | + |
| YPY | Fort Chipewyan |  | Canada |  |
| YAG | Fort Frances |  | Canada |  |
| YGH | Fort Good Hope |  | Canada | + |
| YFH | Fort Hope |  | Canada | + |
| YJF | Fort Liard |  | Canada | + |
| HZP | Fort Mackay |  | Canada | + |
| JHL | Fort McKay |  | Canada | + |
| NML | Fort McMurray |  | Canada | + |
| YMM | Fort McMurray |  | Canada |  |
| ZFM | Fort McPherson |  | Canada | + |
| YYE | Fort Nelson |  | Canada |  |
| YFL | Fort Reliance |  | Canada | + |
| YFR | Fort Resolution |  | Canada | + |
| YER | Fort Severn |  | Canada | + |
| YFS | Fort Simpson |  | Canada |  |
| YSM | Fort Smith |  | Canada |  |
| YXJ | Fort St John |  | Canada |  |
| YFC | Fredericton |  | Canada |  |
| YSI | Frying Pan Island |  | Canada | + |
| SYF | Gabriola Island |  | Canada | + |
| YMF | Galiano Island |  | Canada | + |
| YRA | Gamètì |  | Canada | + |
| YQX | Gander |  | Canada |  |
| YGP | Gaspé |  | Canada |  |
| YND | Gatineau |  | Canada | + |
| YGQ | Geraldton, ON |  | Canada | + |
| YGX | Gillam |  | Canada | + |
| YGM | Gimli |  | Canada | + |
| YHK | Gjoa Haven |  | Canada | + |
| YGO | Gods Lake Narrows |  | Canada | + |
| ZGI | Gods River |  | Canada | + |
| YYR | Goose Bay |  | Canada |  |
| YZE | Gore Bay |  | Canada | + |
| YGE | Gorge Harbour |  | Canada | + |
| ZGF | Grand Forks, BC |  | Canada | + |
| YQU | Grande Prairie |  | Canada |  |
| YQA | Gravenhurst |  | Canada | + |
| DAS | Great Bear Lake |  | Canada | + |
| YZX | Greenwood, NS |  | Canada | + |
| YGZ | Grise Fiord |  | Canada | + |
| YHT | Haines Junction |  | Canada | + |
| YHZ | Halifax |  | Canada |  |
| YHM | Hamilton |  | Canada |  |
| YTB | Hartley Bay |  | Canada | + |
| YDJ | Hatchet Lake |  | Canada | + |
| YGV | Havre-Saint-Pierre |  | Canada | + |
| YHY | Hay River |  | Canada |  |
| YHF | Hearst |  | Canada | + |
| YHC | Hecate Island |  | Canada | + |
| YOJ | High Level |  | Canada |  |
| ZHP | High Prairie |  | Canada | + |
| YJP | Hinton |  | Canada | + |
| YHE | Hope |  | Canada | + |
| JOJ | Hope Bay |  | Canada | + |
| UZM | Hope Bay |  | Canada | + |
| YHO | Hopedale |  | Canada | + |
| YHN | Hornepayne |  | Canada | + |
| YHB | Hudson Bay |  | Canada | + |
| YNH | Hudson's Hope |  | Canada | + |
| YGT | Igloolik |  | Canada | + |
| ZUC | Ignace |  | Canada | + |
| YGR | Îles-de-la-Madeleine |  | Canada |  |
| ILF | Ilford |  | Canada | + |
| YPH | Inukjuak |  | Canada |  |
| YEV | Inuvik |  | Canada |  |
| YFB | Iqaluit |  | Canada |  |
| YIV | Island Lake |  | Canada | + |
| YIK | Ivujivik |  | Canada |  |
| YJA | Jasper, AB |  | Canada | + |
| ZJG | Jenpeg |  | Canada | + |
| YKA | Kamloops |  | Canada |  |
| XGR | Kangiqsualujjuaq |  | Canada |  |
| YWB | Kangiqsujuaq |  | Canada |  |
| YKG | Kangirsuk |  | Canada |  |
| YYU | Kapuskasing |  | Canada | + |
| XKS | Kasabonika |  | Canada | + |
| YDU | Kasba Lake |  | Canada | + |
| ZKE | Kashechewan |  | Canada | + |
| YAU | Kattiniq |  | Canada | + |
| KEW | Keewaywin |  | Canada | + |
| ZKG | Kégashka |  | Canada | + |
| YLW | Kelowna |  | Canada |  |
| KES | Kelsey |  | Canada | + |
| GHK | Kennedy Lake |  | Canada | + |
| YQK | Kenora |  | Canada |  |
| YKJ | Key Lake |  | Canada | + |
| YLC | Kimmirut |  | Canada |  |
| YRD | Kimsquit Valley |  | Canada | + |
| YKD | Kincardine |  | Canada | + |
| YKY | Kindersley |  | Canada | + |
| KIF | Kingfisher Lake |  | Canada | + |
| YGK | Kingston |  | Canada |  |
| YTE | Kinngait |  | Canada | + |
| KFM | Kirby Lake |  | Canada | + |
| YKX | Kirkland Lake |  | Canada | + |
| YKF | Kitchener |  | Canada |  |
| YKK | Kitkatla |  | Canada | + |
| YKT | Klemtu |  | Canada | + |
| YKE | Knee Lake |  | Canada | + |
| YBB | Kugaaruk |  | Canada | + |
| YCO | Kugluktuk |  | Canada |  |
| YVP | Kuujjuaq |  | Canada |  |
| YGW | Kuujjuarapik |  | Canada |  |
| YGL | La Grande |  | Canada |  |
| YAR | La Grande-3 |  | Canada | + |
| YAH | La Grande-4 |  | Canada | + |
| ZGS | La Romaine |  | Canada | + |
| YVC | La Ronge |  | Canada | + |
| SSQ | La Sarre |  | Canada | + |
| ZLT | La Tabatière |  | Canada | + |
| YLQ | La Tuque |  | Canada | + |
| XLB | Lac Brochet |  | Canada | + |
| YLB | Lac la Biche |  | Canada | + |
| YLY | Langley |  | Canada | + |
| YLH | Lansdowne House |  | Canada | + |
| LRQ | Laurie River |  | Canada | + |
| YLR | Leaf Rapids |  | Canada | + |
| YLS | Lebel-sur-Quévillon |  | Canada | + |
| YQL | Lethbridge |  | Canada |  |
| ZGR | Little Grand Rapids |  | Canada | + |
| YLL | Lloydminster |  | Canada |  |
| YXU | London |  | Canada |  |
| YLP | Longue-Pointe-de-Mingan |  | Canada | + |
| YSG | Lutselk'e |  | Canada | + |
| YYL | Lynn Lake |  | Canada | + |
| XMP | Macmillan Pass |  | Canada | + |
| YMN | Makkovik |  | Canada | + |
| YMG | Manitouwadge |  | Canada | + |
| YAQ | Maple Bay |  | Canada | + |
| YSP | Marathon, ON |  | Canada | + |
| YMV | Mary River |  | Canada | + |
| YMH | Mary's Harbour |  | Canada | + |
| ZMT | Masset |  | Canada |  |
| YNM | Matagami |  | Canada | + |
| YME | Matane |  | Canada | + |
| YAV | Mayne Island |  | Canada | + |
| YMA | Mayo |  | Canada | + |
| YLJ | Meadow Lake |  | Canada | + |
| YXH | Medicine Hat |  | Canada |  |
| YMB | Merritt |  | Canada | + |
| YMW | Messines |  | Canada | + |
| YMX | Mirabel |  | Canada |  |
| YCH | Miramichi |  | Canada |  |
| YQM | Moncton |  | Canada |  |
| YYY | Mont-Joli |  | Canada |  |
| YTM | Mont-Tremblant |  | Canada | + |
| YHU (printed MET) | Montréal · Métropolitain |  | Canada |  |
| YUL | Montréal · Trudeau |  | Canada |  |
| YMJ | Moose Jaw |  | Canada |  |
| YMO | Moosonee |  | Canada |  |
| MSA | Muskrat Dam |  | Canada | + |
| KM8 | Musselwhite |  | Canada |  |
| YMU | Musselwhite |  | Canada |  |
| YDP | Nain |  | Canada | + |
| YQN | Nakina |  | Canada | + |
| ZNU | Namu |  | Canada | + |
| YCD | Nanaimo |  | Canada |  |
| ZNA | Nanaimo |  | Canada | + |
| YNA | Natashquan |  | Canada |  |
| YNP | Natuashish |  | Canada | + |
| YUT | Naujaat |  | Canada | + |
| YNS | Nemiscau |  | Canada |  |
| YVQ | Norman Wells |  | Canada |  |
| YQW | North Battleford |  | Canada | + |
| YYB | North Bay |  | Canada |  |
| YNO | North Spirit Lake |  | Canada | + |
| YNE | Norway House |  | Canada | + |
| YDW | Obre Lake |  | Canada | + |
| ZOF | Ocean Falls |  | Canada | + |
| YOG | Ogoki Post |  | Canada | + |
| YOC | Old Crow |  | Canada |  |
| YBS | Opapimiskan Lake |  | Canada | + |
| YCX | Oromocto |  | Canada | + |
| YOO | Oshawa |  | Canada | + |
| YOW | Ottawa |  | Canada |  |
| YRO | Ottawa |  | Canada | + |
| YOS | Owen Sound |  | Canada | + |
| YOH | Oxford House |  | Canada | + |
| YXP | Pangnirtung |  | Canada | + |
| YPD | Parry Sound |  | Canada | + |
| YPC | Paulatuk |  | Canada | + |
| YPE | Peace River |  | Canada |  |
| YPO | Peawanuck |  | Canada | + |
| YTA | Pembroke |  | Canada | + |
| YPT | Pender Harbour |  | Canada | + |
| YYF | Penticton |  | Canada |  |
| YWA | Petawawa |  | Canada | + |
| YPQ | Peterborough |  | Canada |  |
| YPL | Pickle Lake |  | Canada | + |
| YPM | Pikangikum |  | Canada | + |
| PIW | Pikwitonei |  | Canada | + |
| WPC | Pincher Creek |  | Canada | + |
| ZPO | Pinehouse Lake |  | Canada | + |
| YNL | Points North Landing |  | Canada | + |
| YIO | Pond Inlet |  | Canada | + |
| YHP | Poplar Hill |  | Canada | + |
| XPP | Poplar River |  | Canada | + |
| YPB | Port Alberni |  | Canada | + |
| YZT | Port Hardy |  | Canada |  |
| YPS | Port Hawkesbury |  | Canada | + |
| YHA | Port Hope Simpson |  | Canada | + |
| YMP | Port McNeill |  | Canada | + |
| YPN | Port-Menier |  | Canada | + |
| YPG | Portage la Prairie |  | Canada | + |
| YSO | Postville |  | Canada | + |
| WPL | Powell River |  | Canada | + |
| YPW | Powell River |  | Canada |  |
| PFM | Primrose |  | Canada | + |
| YPA | Prince Albert |  | Canada |  |
| YXS | Prince George |  | Canada |  |
| YPR | Prince Rupert |  | Canada |  |
| ZSW | Prince Rupert |  | Canada | + |
| XPK | Pukatawagan |  | Canada | + |
| YPX | Puvirnituq |  | Canada |  |
| YVM | Qikiqtarjuaq |  | Canada | + |
| YQJ | Quadra Island |  | Canada | + |
| XQU | Qualicum Beach |  | Canada |  |
| YQC | Quaqtaq |  | Canada |  |
| YQB | Quebec City | Québec | Canada |  |
| ZQS | Queen Charlotte |  | Canada | + |
| YQZ | Quesnel |  | Canada | + |
| YOP | Rainbow Lake |  | Canada | + |
| YSD | Ralston |  | Canada | + |
| YRT | Rankin Inlet |  | Canada |  |
| YQF | Red Deer |  | Canada |  |
| YRL | Red Lake |  | Canada | + |
| YRS | Red Sucker Lake |  | Canada | + |
| YQR | Regina |  | Canada |  |
| YRB | Resolute Bay |  | Canada | + |
| YRV | Revelstoke |  | Canada | + |
| YRG | Rigolet |  | Canada | + |
| YXK | Rimouski |  | Canada | + |
| YRN | Rivers Inlet |  | Canada | + |
| YRI | Rivière-du-Loup |  | Canada |  |
| YRJ | Roberval |  | Canada |  |
| YRM | Rocky Mountain House |  | Canada | + |
| XRR | Ross River |  | Canada | + |
| ZRJ | Round Lake |  | Canada | + |
| YUY | Rouyn-Noranda |  | Canada |  |
| YSA | Sable Island |  | Canada | + |
| ZPB | Sachigo Lake |  | Canada | + |
| YSY | Sachs Harbour |  | Canada |  |
| YSV | Saglek |  | Canada | + |
| YIF | Saint-Augustin |  | Canada | + |
| YJN | Saint-Jean-sur-Richelieu |  | Canada | + |
| YSJ | Saint John |  | Canada |  |
| YSL | Saint-Léonard |  | Canada | + |
| YZG | Salluit |  | Canada |  |
| YSN | Salmon Arm |  | Canada | + |
| YGG | Salt Spring Island |  | Canada | + |
| YZP | Sandspit |  | Canada |  |
| ZSJ | Sandy Lake |  | Canada | + |
| YSK | Sanikiluaq |  | Canada | + |
| YUX | Sanirajak |  | Canada | + |
| YZR | Sarnia |  | Canada |  |
| YXE | Saskatoon |  | Canada |  |
| YAJ | Saturna Island |  | Canada | + |
| YAM | Sault Ste. Marie | Sault-Sainte-Marie | Canada |  |
| YKL | Schefferville |  | Canada |  |
| YHS | Sechelt |  | Canada | + |
| YZV | Sept-Îles |  | Canada |  |
| ZTM | Shamattawa |  | Canada | + |
| YEM | Sheguiandah |  | Canada | + |
| YSC | Sherbrooke |  | Canada | + |
| YXL | Sioux Lookout |  | Canada |  |
| YZH | Slave Lake |  | Canada | + |
| YYD | Smithers |  | Canada |  |
| YSH | Smiths Falls |  | Canada | + |
| YNX | Snap Lake |  | Canada | + |
| XSI | South Indian Lake |  | Canada | + |
| YSE | Squamish |  | Canada | + |
| YAY | St. Anthony |  | Canada |  |
| YCM | St. Catharines |  | Canada | + |
| YYT | St. John's |  | Canada |  |
| YFX | St. Lewis |  | Canada | + |
| YST | St. Theresa Point |  | Canada | + |
| YQS | St Thomas, ON |  | Canada | + |
| ZST | Stewart |  | Canada | + |
| YSF | Stony Rapids |  | Canada | + |
| YIG | Stuart Island |  | Canada | + |
| YSB | Sudbury |  | Canada |  |
| YTG | Sullivan Bay |  | Canada | + |
| SUR | Summer Beaver |  | Canada | + |
| YSU | Summerside |  | Canada | + |
| ZJN | Swan River |  | Canada | + |
| YYN | Swift Current |  | Canada |  |
| YQY | Sydney |  | Canada |  |
| XTL | Tadoule Lake |  | Canada | + |
| ZTS | Tahsis |  | Canada | + |
| YYH | Taloyoak |  | Canada |  |
| GSL | Taltheilei Narrows |  | Canada | + |
| YTQ | Tasiujaq |  | Canada | + |
| YXT | Terrace |  | Canada |  |
| YZW | Teslin |  | Canada | + |
| ZTB | Tête-à-la-Baleine |  | Canada | + |
| YGB | Texada |  | Canada | + |
| YQD | The Pas |  | Canada | + |
| YBQ | Thetis Island |  | Canada | + |
| YTD | Thicket Portage |  | Canada | + |
| YTH | Thompson |  | Canada |  |
| YQT | Thunder Bay |  | Canada |  |
| YTS | Timmins |  | Canada |  |
| YTT | Tisdale |  | Canada | + |
| YAZ | Tofino |  | Canada |  |
| YTP | Tofino |  | Canada | + |
| YTZ | Toronto · Billy Bishop | Toronto · Billy-Bishop | Canada |  |
| YYZ | Toronto · Pearson |  | Canada |  |
| YZZ | Trail |  | Canada |  |
| YTR | Trenton, ON |  | Canada | + |
| YRQ | Trois-Rivières |  | Canada | + |
| YUB | Tuktoyaktuk |  | Canada | + |
| ZFN | Tulita |  | Canada | + |
| TUX | Tumbler Ridge |  | Canada | + |
| TNS | Tungsten |  | Canada | + |
| YHI | Ulukhaktok |  | Canada | + |
| YUD | Umiujaq |  | Canada |  |
| YBE | Uranium City |  | Canada | + |
| YVO | Val-d'Or |  | Canada |  |
| CXH | Vancouver |  | Canada | + |
| YVR | Vancouver |  | Canada |  |
| YVG | Vermilion |  | Canada | + |
| YVE | Vernon |  | Canada | + |
| YWH | Victoria |  | Canada | + |
| YYJ | Victoria |  | Canada |  |
| YWK | Wabush |  | Canada |  |
| YKQ | Waskaganish |  | Canada |  |
| YQH | Watson Lake |  | Canada | + |
| YXZ | Wawa |  | Canada | + |
| YWP | Webequie |  | Canada | + |
| YFJ | Wekweètì |  | Canada | + |
| YNC | Wemindji |  | Canada | + |
| CBA | West Kelowna |  | Canada | + |
| YXN | Whale Cove |  | Canada | + |
| YLE | Whatì |  | Canada | + |
| YWS | Whistler |  | Canada | + |
| YWR | White River |  | Canada | + |
| YZU | Whitecourt |  | Canada | + |
| YXY | Whitehorse |  | Canada |  |
| YVV | Wiarton |  | Canada | + |
| YWM | Williams Harbour |  | Canada | + |
| YWL | Williams Lake |  | Canada |  |
| YQG | Windsor |  | Canada |  |
| YWG | Winnipeg |  | Canada |  |
| ZWL | Wollaston Lake |  | Canada | + |
| YWY | Wrigley |  | Canada | + |
| WNN | Wunnumin Lake |  | Canada | + |
| YQI | Yarmouth |  | Canada |  |
| YZF | Yellowknife |  | Canada |  |
| ZAC | York Landing |  | Canada | + |
| YQV | Yorkton |  | Canada | + |
| BVC | Boa Vista, Cape Verde |  | Cape Verde | + |
| MMO | Maio |  | Cape Verde | + |
| RAI | Praia |  | Cape Verde | + |
| SID | Sal Island |  | Cape Verde | + |
| SFL | São Filipe |  | Cape Verde | + |
| SNE | São Nicolau |  | Cape Verde | + |
| VXE | São Vicente |  | Cape Verde | + |
| MTI | Vila do Mosteiros |  | Cape Verde | + |
| BON | Bonaire |  | Caribbean Netherlands |  |
| SAB | Saba |  | Caribbean Netherlands | + |
| EUX | Sint Eustatius |  | Caribbean Netherlands | + |
| CYB | Cayman Brac |  | Cayman Islands |  |
| GCM | Grand Cayman | Grand Caïman | Cayman Islands |  |
| LYB | Little Cayman |  | Cayman Islands | + |
| BMF | Bakouma |  | Central African Republic | + |
| BBY | Bambari |  | Central African Republic | + |
| BGU | Bangassou |  | Central African Republic | + |
| BGF | Bangui |  | Central African Republic | + |
| BTG | Batangafo |  | Central African Republic | + |
| BBT | Berbérati |  | Central African Republic | + |
| IRO | Birao |  | Central African Republic | + |
| BSN | Bossangoa |  | Central African Republic | + |
| BOP | Bouar |  | Central African Republic | + |
| BCF | Bouca |  | Central African Republic | + |
| BOZ | Bozoum |  | Central African Republic | + |
| BIV | Bria |  | Central African Republic | + |
| CRF | Carnot |  | Central African Republic | + |
| KWD | Kavadja |  | Central African Republic | + |
| MKI | Mboki |  | Central African Republic | + |
| GDI | Melle |  | Central African Republic | + |
| NDL | N'délé |  | Central African Republic | + |
| ODA | Ouadda |  | Central African Republic | + |
| ODJ | Ouanda Djallé |  | Central African Republic | + |
| RFA | Rafaï |  | Central African Republic | + |
| AIG | Yalinga |  | Central African Republic | + |
| IMO | Zemio |  | Central African Republic | + |
| AEH | Abeche |  | Chad | + |
| AOD | Abou-Deïa |  | Chad | + |
| AMC | Am Timan |  | Chad | + |
| ATV | Ati |  | Chad | + |
| BKR | Bokoro |  | Chad | + |
| OTC | Bol |  | Chad | + |
| OGR | Bongor |  | Chad | + |
| OUT | Bousso |  | Chad | + |
| FYT | Faya-Largeau |  | Chad | + |
| LTC | Lai |  | Chad | + |
| AMO | Mao |  | Chad | + |
| MEF | Melfi |  | Chad | + |
| MVO | Mongo |  | Chad | + |
| MQQ | Moundou |  | Chad | + |
| NDJ | N'djamena |  | Chad | + |
| OUM | Oum Hadjer |  | Chad | + |
| PLF | Pala |  | Chad | + |
| SRH | Sarh |  | Chad | + |
| AKM | Zakouma |  | Chad | + |
| ZUD | Ancud |  | Chile | + |
| ANF | Antofagasta |  | Chile |  |
| ARI | Arica |  | Chile |  |
| DPB | Bahía Inútil |  | Chile | + |
| BBA | Balmaceda |  | Chile |  |
| CJC | Calama |  | Chile |  |
| MHC | Castro |  | Chile | + |
| WCA | Castro |  | Chile | + |
| SMB | Cerro Sombrero |  | Chile | + |
| WCH | Chaitén |  | Chile | + |
| CNR | Chañaral |  | Chile | + |
| CCH | Chile Chico |  | Chile | + |
| YAI | Chillán |  | Chile | + |
| LGR | Cochrane, Chile |  | Chile | + |
| CCP | Concepcion |  | Chile |  |
| CPO | Copiapo |  | Chile |  |
| COW | Coquimbo |  | Chile | + |
| GXQ | Coyhaique |  | Chile | + |
| ESR | El Salvador |  | Chile |  |
| FRT | Frutillar |  | Chile | + |
| FFU | Futaleufu |  | Chile | + |
| IQQ | Iquique |  | Chile |  |
| IPC | Isla de Pascua |  | Chile |  |
| LSC | La Serena |  | Chile |  |
| ZLR | Linares |  | Chile | + |
| LOB | Los Andes |  | Chile | + |
| LSQ | Los Ángeles, Chile |  | Chile | + |
| ZOS | Osorno |  | Chile |  |
| OVL | Ovalle |  | Chile | + |
| WAP | Palena |  | Chile | + |
| CPP | Pica |  | Chile | + |
| WPR | Porvenir |  | Chile | + |
| ZPC | Pucón |  | Chile | + |
| WPA | Puerto Aysén |  | Chile | + |
| PMC | Puerto Montt |  | Chile |  |
| PNT | Puerto Natales |  | Chile |  |
| PUX | Puerto Varas |  | Chile | + |
| WPU | Puerto Williams |  | Chile | + |
| PUQ | Punta Arenas |  | Chile |  |
| SSD | San Felipe, Chile |  | Chile | + |
| SCL | Santiago |  | Chile |  |
| TLX | Talca |  | Chile | + |
| TTC | Taltal |  | Chile | + |
| PZS | Temuco |  | Chile | + |
| ZCO | Temuco |  | Chile |  |
| TOQ | Tocopilla |  | Chile | + |
| ZAL | Valdivia |  | Chile |  |
| VLR | Vallenar |  | Chile | + |
| ZIC | Victoria, Chile |  | Chile | + |
| KNA | Viña del Mar |  | Chile | + |
| VAP | Viña del Mar |  | Chile | + |
| AKU | Aksu |  | China |  |
| AAT | Altay |  | China |  |
| AKA | Ankang |  | China | + |
| AQG | Anqing |  | China |  |
| AOG | Anshan |  | China |  |
| AVA | Anshun |  | China |  |
| AYN | Anyang |  | China | + |
| HQQ | Anyang |  | China | + |
| AEQ | Ar Horqin |  | China | + |
| ACF | Aral |  | China | + |
| YIE | Arxan |  | China |  |
| RHT | Badanjilin |  | China | + |
| DBC | Baicheng |  | China |  |
| BKV | Bailingmiao |  | China | + |
| AEB | Baise |  | China |  |
| NBS | Baishan |  | China |  |
| BPX | Bangda |  | China |  |
| BSD | Baoshan |  | China |  |
| TCZ | Baoshan |  | China |  |
| BAV | Baotou |  | China |  |
| DHH | Barkol |  | China | + |
| AXF | Bayanhot |  | China |  |
| RLK | Bayannur |  | China |  |
| BZX | Bazhong |  | China |  |
| BHY | Beihai |  | China |  |
| NAY | Beijing |  | China | + |
| PEK | Beijing · Capital International |  | China |  |
| PKX | Beijing · Daxing |  | China |  |
| BFU | Bengbu |  | China | + |
| BFY | Bengbu |  | China |  |
| BFJ | Bijie |  | China |  |
| CBZ | Binzhou |  | China | + |
| BPL | Bole |  | China |  |
| BZJ | Bozhou |  | China | + |
| APJ | Burang |  | China | + |
| KJI | Burqin |  | China |  |
| CGQ | Changchun |  | China |  |
| CGD | Changde |  | China |  |
| CNI | Changhai |  | China | + |
| CSX | Changsha |  | China |  |
| CIH | Changzhi |  | China | + |
| CZX | Changzhou |  | China |  |
| CHG | Chaoyang |  | China |  |
| CDE | Chengde |  | China |  |
| CTU | Chengdu |  | China |  |
| HZU | Chengdu |  | China | + |
| TFU | Chengdu |  | China |  |
| HCZ | Chenzhou |  | China |  |
| CIF | Chifeng |  | China |  |
| JUH | Chizhou |  | China | + |
| CKG | Chongqing |  | China |  |
| YGA | Chongqing |  | China | + |
| DLU | Dali |  | China |  |
| DLC | Dalian |  | China |  |
| DDG | Dandong |  | China |  |
| DQA | Daqing |  | China | + |
| DAT | Datong |  | China |  |
| DAX | Dazhou |  | China | + |
| DZH | Dazhou |  | China |  |
| DZU | Dazu |  | China | + |
| LUM | Dehong |  | China |  |
| HXD | Delingha |  | China |  |
| DIG | Diqing |  | China |  |
| HEW | Dongyang |  | China | + |
| DOY | Dongying |  | China |  |
| DNH | Dunhuang |  | China |  |
| EJN | Ejin Banner |  | China | + |
| ENH | Enshi |  | China |  |
| ERL | Erenhot |  | China |  |
| EHU | Ezhou |  | China |  |
| FUO | Foshan |  | China |  |
| FUG | Fuyang |  | China |  |
| FYJ | Fuyuan |  | China |  |
| FYN | Fuyun |  | China |  |
| FOC | Fuzhou |  | China |  |
| GXH | Gannan |  | China |  |
| KOW | Ganzhou |  | China | + |
| DCY | Garzê |  | China |  |
| GZG | Garzê |  | China | + |
| KGT | Garzê |  | China |  |
| GOQ | Golmud |  | China |  |
| GMQ | Golog |  | China |  |
| GHN | Guanghan |  | China | + |
| GYS | Guangyuan |  | China |  |
| CAN | Guangzhou |  | China |  |
| KWL | Guilin |  | China |  |
| KWE | Guiyang |  | China |  |
| GYU | Guyuan |  | China |  |
| XNN | Haidong |  | China |  |
| HAK | Haikou |  | China |  |
| HLD | Hailar |  | China |  |
| HNG | Hainan |  | China | + |
| HMI | Hami |  | China |  |
| HDG | Handan |  | China |  |
| HGH | Hangzhou |  | China |  |
| HZG | Hanzhong |  | China |  |
| HRB | Harbin |  | China |  |
| PFA | Harbin |  | China | + |
| HCJ | Hechi |  | China |  |
| HFE | Hefei |  | China |  |
| DTU | Heihe |  | China |  |
| HEK | Heihe |  | China |  |
| HJB | Hejing |  | China | + |
| HNY | Hengyang |  | China | + |
| HZA | Heze |  | China |  |
| HET | Hohhot |  | China |  |
| HUO | Holingol |  | China |  |
| AHJ | Hongyuan |  | China | + |
| HTN | Hotan |  | China |  |
| HIA | Huai'an |  | China |  |
| HJJ | Huaihua |  | China |  |
| TXN | Huangshan |  | China |  |
| HUZ | Huizhou |  | China |  |
| DWS | Hulunbuir |  | China | + |
| DEQ | Huzhou |  | China | + |
| YIN | Ili |  | China |  |
| JGS | Ji'an |  | China |  |
| JGD | Jiagedaqi |  | China |  |
| JMU | Jiamusi |  | China |  |
| JDE | Jiande |  | China | + |
| JSJ | Jiansanjiang |  | China |  |
| JNH | Jiaxing |  | China |  |
| JGN | Jiayuguan |  | China |  |
| SWA | Jieyang |  | China |  |
| JIL | Jilin |  | China | + |
| TNA | Jinan |  | China |  |
| JIC | Jinchang |  | China |  |
| JDZ | Jingdezhen |  | China |  |
| JHG | Jinghong |  | China |  |
| SHS | Jingzhou |  | China |  |
| JNG | Jining |  | China |  |
| JNZ | Jinzhou |  | China |  |
| JIU | Jiujiang |  | China | + |
| JXA | Jixi |  | China |  |
| KJH | Kaili |  | China |  |
| KRY | Karamay |  | China | + |
| KHG | Kashgar |  | China |  |
| KRL | Korla |  | China |  |
| KMG | Kunming |  | China |  |
| KCA | Kuqa |  | China | + |
| LFH | Lanping Bai |  | China | + |
| LHW | Lanzhou |  | China |  |
| LSG | Leshan |  | China | + |
| LIA | Liangping |  | China | + |
| XIC | Liangshan |  | China |  |
| LYG | Lianyungang |  | China |  |
| LLB | Libo |  | China | + |
| LJG | Lijiang |  | China |  |
| CWJ | Lincang |  | China |  |
| LNJ | Lincang |  | China |  |
| LFQ | Linfen |  | China |  |
| LYI | Linyi |  | China |  |
| HZH | Liping |  | China |  |
| LIJ | Lishui |  | China | + |
| LPF | Liupanshui |  | China |  |
| LZH | Liuzhou |  | China |  |
| LCS | Longchuan |  | China | + |
| LNL | Longnan |  | China |  |
| LCX | Longyan |  | China |  |
| LLV | Lüliang |  | China |  |
| LYA | Luoyang |  | China |  |
| LZO | Luzhou |  | China |  |
| NZH | Manzhouli |  | China |  |
| MXZ | Meizhou |  | China | + |
| HTT | Mengnai |  | China |  |
| BCJ | Mianyang |  | China | + |
| MIG | Mianyang |  | China |  |
| OHE | Mohe |  | China |  |
| MDG | Mudanjiang |  | China |  |
| KHN | Nanchang |  | China |  |
| YHJ | Nanchang |  | China | + |
| LZG | Nanchong |  | China |  |
| NAO | Nanchong |  | China | + |
| NKG | Nanjing |  | China |  |
| NNG | Nanning |  | China |  |
| NTG | Nantong |  | China |  |
| NNY | Nanyang |  | China | + |
| NJJ | Nenjiang |  | China | + |
| XRQ | New Barag Right Banner |  | China | + |
| JZH | Ngawa |  | China |  |
| NGB | Ningbo |  | China |  |
| NLH | Ninglang |  | China |  |
| LZY | Nyingchi |  | China |  |
| DSN | Ordos |  | China |  |
| WRH | Orku |  | China | + |
| OTQ | Otog Front Banner |  | China | + |
| PZI | Panzhihua |  | China |  |
| JMJ | Pu'er |  | China |  |
| SYM | Pu'er |  | China | + |
| JIQ | Qianjiang |  | China |  |
| IQM | Qiemo |  | China |  |
| HBQ | Qilian |  | China | + |
| TAO | Qingdao |  | China |  |
| IQN | Qingyang |  | China |  |
| BPE | Qinhuangdao |  | China |  |
| BAR | Qionghai |  | China |  |
| NDG | Qiqihar |  | China |  |
| JBK | Qitai |  | China | + |
| JJN | Quanzhou |  | China |  |
| JUZ | Quzhou |  | China |  |
| RIZ | Rizhao |  | China |  |
| RUG | Rugao |  | China | + |
| JRJ | Ruijin |  | China | + |
| RQA | Ruoqiang Town |  | China |  |
| SQJ | Sanming |  | China |  |
| SYX | Sanya |  | China |  |
| QSZ | Shache |  | China |  |
| SHA | Shanghai · Hongqiao |  | China |  |
| PVG | Shanghai · Pudong |  | China |  |
| DFA | Shangluo |  | China | + |
| SQD | Shangrao |  | China |  |
| LGZ | Shannan |  | China | + |
| LXA | Shannan |  | China |  |
| SXJ | Shanshan |  | China | + |
| HSC | Shaoguan |  | China |  |
| WGN | Shaoyang |  | China |  |
| HPG | Shennongjia |  | China |  |
| SHE | Shenyang |  | China |  |
| SZX | Shenzhen |  | China |  |
| SHF | Shihezi |  | China | + |
| LCT | Shijiazhuang |  | China | + |
| SJW | Shijiazhuang |  | China |  |
| NGQ | Shiquanhe |  | China |  |
| WDS | Shiyan |  | China |  |
| SZH | Shuozhou |  | China |  |
| YSQ | Songyuan |  | China |  |
| HSF | Suifenhe |  | China | + |
| HLJ | Suihua |  | China | + |
| SZV | Suzhou |  | China | + |
| TCG | Tacheng |  | China | + |
| TYC | Taiyuan |  | China | + |
| TYN | Taiyuan |  | China |  |
| HYN | Taizhou |  | China |  |
| TVS | Tangshan |  | China | + |
| HQL | Tashikuergan |  | China |  |
| TSN | Tianjin |  | China |  |
| THQ | Tianshui |  | China |  |
| TNH | Tonghua |  | China |  |
| TGO | Tongliao |  | China |  |
| DEJ | Tongren |  | China | + |
| TEN | Tongren |  | China |  |
| TWC | Tumxuk |  | China | + |
| TLQ | Turpan |  | China |  |
| HLH | Ulanhot |  | China | + |
| UCB | Ulanqab |  | China |  |
| WZQ | Urad Middle Banner |  | China | + |
| URC | Ürümqi |  | China |  |
| WXN | Wanzhou |  | China | + |
| WEF | Weifang |  | China |  |
| WEH | Weihai |  | China |  |
| WNH | Wenshan |  | China | + |
| WNZ | Wenzhou |  | China |  |
| WUA | Wuhai |  | China |  |
| WHN | Wuhan |  | China | + |
| WUH | Wuhan |  | China |  |
| WHA | Wuhu |  | China |  |
| WHU | Wuhu |  | China | + |
| OTO | Wulan |  | China | + |
| CQW | Wulong |  | China |  |
| WSK | Wushan |  | China | + |
| WUX | Wuxi |  | China |  |
| WUS | Wuyishan |  | China |  |
| WUZ | Wuzhou |  | China |  |
| SIA | Xi'an |  | China | + |
| XIY | Xi'an |  | China |  |
| XMN | Xiamen |  | China |  |
| DXJ | Xiangxi |  | China | + |
| LHK | Xiangyang |  | China | + |
| XFN | Xiangyang |  | China |  |
| DDR | Xigazê |  | China |  |
| RKZ | Xigazê |  | China |  |
| XIL | Xilinhot |  | China |  |
| XEN | Xingcheng |  | China | + |
| XIN | Xingning |  | China | + |
| XNT | Xingtai |  | China | + |
| ACX | Xingyi |  | China |  |
| XAI | Xinyang |  | China |  |
| NLT | Xinyuan |  | China |  |
| WUT | Xinzhou |  | China | + |
| XUZ | Xuzhou |  | China |  |
| ENY | Yan'an |  | China |  |
| YNZ | Yancheng |  | China |  |
| YTY | Yangzhou |  | China |  |
| YNJ | Yanji |  | China |  |
| PNJ | Yantai |  | China | + |
| YNT | Yantai |  | China |  |
| YBP | Yibin |  | China |  |
| YIH | Yichang |  | China |  |
| LDS | Yichun |  | China |  |
| YIC | Yichun |  | China |  |
| INC | Yinchuan |  | China |  |
| YEH | Yinchuan |  | China | + |
| YKH | Yingkou |  | China |  |
| YIW | Yiwu |  | China |  |
| LLF | Yongzhou |  | China |  |
| YUA | Yuanmou |  | China | + |
| YYA | Yueyang |  | China |  |
| UYN | Yulin |  | China |  |
| YLX | Yulin |  | China |  |
| YCU | Yuncheng |  | China |  |
| YUS | Yushu |  | China |  |
| YTW | Yutian |  | China | + |
| NZL | Zhalantun |  | China |  |
| DYG | Zhangjiajie |  | China |  |
| ZQZ | Zhangjiakou |  | China |  |
| YZY | Zhangye |  | China |  |
| ZHA | Zhanjiang |  | China |  |
| ZFL | Zhaosu |  | China | + |
| ZAT | Zhaotong |  | China | + |
| CGO | Zhengzhou |  | China |  |
| HSJ | Zhengzhou |  | China | + |
| AZJ | Zhenjiang |  | China | + |
| ZGN | Zhongshan |  | China | + |
| ZHY | Zhongwei |  | China |  |
| HSN | Zhoushan |  | China |  |
| ZUH | Zhuhai |  | China |  |
| ZKL | Zigong |  | China | + |
| WMT | Zunyi |  | China |  |
| ZYI | Zunyi |  | China |  |
| XCH | Christmas Island |  | Christmas Island | + |
| CCK | Cocos Islands | Îles Cocos | Cocos (Keeling) Islands | + |
| ACD | Acandí |  | Colombia | + |
| ARF | Acaricuara |  | Colombia | + |
| HAY | Aguachica |  | Colombia | + |
| AFI | Amalfi |  | Colombia | + |
| API | Apiay |  | Colombia | + |
| ACR | Araracuara |  | Colombia | + |
| AUC | Arauca |  | Colombia |  |
| ARQ | Arauquita |  | Colombia | + |
| ARO | Arboletes |  | Colombia | + |
| ACM | Arica, Colombia |  | Colombia | + |
| AXM | Armenia |  | Colombia |  |
| AYC | Ayacucho, Colombia |  | Colombia | + |
| AYA | Ayapel |  | Colombia | + |
| BHF | Bahía Solano |  | Colombia | + |
| BSC | Bahía Solano |  | Colombia |  |
| PZR | Bajo Baudó |  | Colombia | + |
| BAC | Barranca de Upia |  | Colombia | + |
| EJA | Barrancabermeja |  | Colombia |  |
| NBB | Barranco Minas |  | Colombia | + |
| BAQ | Barranquilla |  | Colombia |  |
| BOG | Bogota |  | Colombia |  |
| BGA | Bucaramanga |  | Colombia |  |
| BUN | Buenaventura |  | Colombia |  |
| CLO | Cali |  | Colombia |  |
| HRR | Campiña |  | Colombia | + |
| CJD | Candilejas |  | Colombia | + |
| CPB | Capurganá |  | Colombia | + |
| CQT | Caquetania |  | Colombia | + |
| APO | Carepa |  | Colombia |  |
| CTG | Cartagena | Carthagène | Colombia |  |
| CRC | Cartago |  | Colombia | + |
| CUO | Carurú |  | Colombia | + |
| CSR | Casuarito |  | Colombia | + |
| CAQ | Caucasia |  | Colombia | + |
| CPL | Chaparral |  | Colombia | + |
| IGO | Chigorodó |  | Colombia | + |
| IVO | Chivolo |  | Colombia | + |
| CIM | Cimitarra |  | Colombia | + |
| DZI | Codazzi |  | Colombia | + |
| COG | Condoto |  | Colombia | + |
| CZU | Corozal |  | Colombia |  |
| CVE | Coveñas |  | Colombia | + |
| RAV | Cravo Norte |  | Colombia | + |
| CUC | Cúcuta |  | Colombia |  |
| CUI | Currillo |  | Colombia | + |
| EBG | El Bagre |  | Colombia | + |
| ELB | El Banco |  | Colombia | + |
| ECR | El Charco |  | Colombia | + |
| ECO | El Encanto |  | Colombia | + |
| FLA | Florencia |  | Colombia |  |
| FDA | Fundación |  | Colombia | + |
| GIR | Girardot |  | Colombia | + |
| GCA | Guacamayas |  | Colombia | + |
| GAA | Guamal |  | Colombia | + |
| GPI | Guapi |  | Colombia |  |
| GMC | Guerima |  | Colombia | + |
| HTZ | Hato Corozal |  | Colombia | + |
| IBE | Ibagué |  | Colombia |  |
| IPI | Ipiales |  | Colombia |  |
| ISD | Iscuandé |  | Colombia | + |
| JUO | Juradó |  | Colombia | + |
| LCR | La Chorrera |  | Colombia | + |
| PAL | La Dorada |  | Colombia | + |
| LGT | La Gaviota |  | Colombia | + |
| LMC | La Macarena |  | Colombia | + |
| LPD | La Pedrera |  | Colombia | + |
| LPE | La Primavera |  | Colombia | + |
| URI | La Uribe |  | Colombia | + |
| LET | Leticia |  | Colombia |  |
| NAD | Macanal |  | Colombia | + |
| MGN | Magangué |  | Colombia | + |
| MCJ | Maicao |  | Colombia | + |
| MZL | Manizales |  | Colombia |  |
| MQU | Mariquita |  | Colombia | + |
| MDE | Medellin |  | Colombia |  |
| EOH | Medellín |  | Colombia |  |
| MND | Medina, Colombia |  | Colombia | + |
| LMX | Micay |  | Colombia | + |
| MFS | Miraflores |  | Colombia | + |
| MIX | Mirití-Paraná |  | Colombia | + |
| MVP | Mitú |  | Colombia |  |
| MFB | Monfort |  | Colombia | + |
| MTB | Montelíbano |  | Colombia | + |
| MTR | Montería |  | Colombia |  |
| MOY | Monterrey, Colombia |  | Colombia | + |
| MHF | Morichal |  | Colombia | + |
| MQR | Mosquera |  | Colombia | + |
| ULS | Mulatos |  | Colombia | + |
| NCI | Necocli |  | Colombia | + |
| NVA | Neiva |  | Colombia |  |
| NUH | Nunchia |  | Colombia | + |
| NQU | Nuquí |  | Colombia | + |
| OCV | Ocaña |  | Colombia | + |
| ORC | Orocue |  | Colombia | + |
| RON | Paipa |  | Colombia | + |
| EUO | Paratebueno |  | Colombia | + |
| PSO | Pasto |  | Colombia |  |
| PYN | Payán |  | Colombia | + |
| PZA | Paz de Ariporo |  | Colombia | + |
| PEI | Pereira |  | Colombia |  |
| SQB | Piedras |  | Colombia | + |
| PTX | Pitalito |  | Colombia | + |
| PLA | Planadas |  | Colombia | + |
| PLT | Plato |  | Colombia | + |
| PPN | Popayán |  | Colombia |  |
| PRE | Pore |  | Colombia | + |
| PVA | Providencia |  | Colombia |  |
| PUU | Puerto Asís |  | Colombia |  |
| PBE | Puerto Berrio |  | Colombia | + |
| PYA | Puerto Boyacá |  | Colombia | + |
| PCR | Puerto Carreño |  | Colombia |  |
| MSK | Puerto Gaitán |  | Colombia | + |
| PDA | Puerto Inírida |  | Colombia |  |
| LQM | Puerto Leguízamo |  | Colombia | + |
| CCO | Puerto López |  | Colombia | + |
| GRA | Puerto Mosquito |  | Colombia | + |
| NAR | Puerto Nare |  | Colombia | + |
| PCC | Puerto Rico, Colombia |  | Colombia | + |
| UIB | Quibdó |  | Colombia |  |
| OTU | Remedios |  | Colombia | + |
| RCH | Riohacha |  | Colombia |  |
| ELJ | Ruperto Polania |  | Colombia | + |
| SNT | Sabana de Torres |  | Colombia | + |
| ADZ | San Andrés |  | Colombia |  |
| SJE | San José del Guaviare |  | Colombia |  |
| SJR | San Juan de Uraba |  | Colombia | + |
| SJH | San Juan del Cesar |  | Colombia | + |
| SQE | San Luis de Palenque |  | Colombia | + |
| SRS | San Marcos |  | Colombia | + |
| NPU | San Pedro de Urabá |  | Colombia | + |
| SVI | San Vicente del Caguán |  | Colombia |  |
| SCA | Santa Catalina |  | Colombia | + |
| MMP | Santa Cruz de Mompóx |  | Colombia | + |
| SMR | Santa Marta |  | Colombia |  |
| SSL | Santa Rosalia |  | Colombia | + |
| SRO | Santana Ramos |  | Colombia | + |
| TLU | Santiago de Tolú |  | Colombia | + |
| RVE | Saravena |  | Colombia | + |
| SOX | Sogamoso |  | Colombia | + |
| SQF | Solano |  | Colombia | + |
| SOH | Solita |  | Colombia | + |
| TTM | Tablón de Tamara |  | Colombia | + |
| TME | Tame |  | Colombia |  |
| TCD | Tarapacá |  | Colombia | + |
| TAU | Tauramena |  | Colombia | + |
| TIB | Tibú |  | Colombia | + |
| TBD | Timbiqui |  | Colombia | + |
| TQS | Tres Esquinas |  | Colombia | + |
| TDA | Trinidad, Colombia |  | Colombia | + |
| ULQ | Tuluá |  | Colombia | + |
| TCO | Tumaco |  | Colombia |  |
| TRB | Turbo |  | Colombia | + |
| UNC | Unguía |  | Colombia | + |
| URR | Urrao |  | Colombia | + |
| VUP | Valledupar |  | Colombia |  |
| VGZ | Villa Garzón |  | Colombia | + |
| VVC | Villavicencio |  | Colombia |  |
| AYG | Yaguará |  | Colombia | + |
| AYI | Yari |  | Colombia | + |
| VAB | Yavarate |  | Colombia | + |
| EYP | Yopal |  | Colombia |  |
| AZT | Zapatoca |  | Colombia | + |
| AJN | Anjouan |  | Comoros | + |
| NWA | Mohéli |  | Comoros | + |
| HAH | Moroni |  | Comoros | + |
| AIT | Aitutaki |  | Cook Islands | + |
| AIU | Atiu |  | Cook Islands | + |
| MGS | Mangaia |  | Cook Islands | + |
| MHX | Manihiki Island |  | Cook Islands | + |
| MUK | Mauke |  | Cook Islands | + |
| MOI | Mitiaro Island |  | Cook Islands | + |
| PYE | Penrhyn |  | Cook Islands | + |
| PZK | Pukapuka |  | Cook Islands | + |
| RAR | Rarotonga |  | Cook Islands | + |
| BCL | Barra del Colorado |  | Costa Rica | + |
| FMG | Brasilito |  | Costa Rica | + |
| CSC | Cañas |  | Costa Rica | + |
| PLD | Carrillo |  | Costa Rica | + |
| ACO | Cóbano |  | Costa Rica | + |
| OTR | Corredores |  | Costa Rica | + |
| TOO | Coto Brus |  | Costa Rica | + |
| DRK | Drake Bay |  | Costa Rica | + |
| GLF | Golfito |  | Costa Rica |  |
| GPL | Guápiles |  | Costa Rica | + |
| FON | La Fortuna |  | Costa Rica |  |
| LIR | Liberia |  | Costa Rica |  |
| LIO | Limón |  | Costa Rica |  |
| LSL | Los Chiles |  | Costa Rica | + |
| PBP | Nandayure |  | Costa Rica | + |
| NCT | Nicoya |  | Costa Rica | + |
| NOB | Nicoya |  | Costa Rica |  |
| PMZ | Palmar Sur |  | Costa Rica | + |
| IPZ | Pérez Zeledón |  | Costa Rica | + |
| PJM | Puerto Jimenez |  | Costa Rica |  |
| BAI | Punta Arenas, Costa Rica |  | Costa Rica | + |
| JAP | Puntarenas |  | Costa Rica | + |
| XQP | Quepos |  | Costa Rica |  |
| RFR | Río Frío |  | Costa Rica | + |
| SJO | San Jose |  | Costa Rica |  |
| SYQ | San Jose |  | Costa Rica |  |
| TNO | Tamarindo |  | Costa Rica | + |
| TMU | Tambor |  | Costa Rica | + |
| TTQ | Tortuguero |  | Costa Rica | + |
| UPL | Upala |  | Costa Rica | + |
| OGO | Abengourou |  | Côte d'Ivoire | + |
| ABJ | Abidjan |  | Côte d'Ivoire | + |
| ABO | Aboisso |  | Côte d'Ivoire | + |
| BDK | Bondoukou |  | Côte d'Ivoire | + |
| BYK | Bouaké |  | Côte d'Ivoire | + |
| BQO | Bouna |  | Côte d'Ivoire | + |
| BXI | Boundiali |  | Côte d'Ivoire | + |
| DJO | Daloa |  | Côte d'Ivoire | + |
| DIM | Dimbokro |  | Côte d'Ivoire | + |
| GGN | Gagnoa |  | Côte d'Ivoire | + |
| BBV | Grand-Béréby |  | Côte d'Ivoire | + |
| GGO | Guiglo |  | Côte d'Ivoire | + |
| KTC | Katiola |  | Côte d'Ivoire | + |
| HGO | Korhogo |  | Côte d'Ivoire | + |
| MJC | Man |  | Côte d'Ivoire | + |
| KEO | Odienné |  | Côte d'Ivoire | + |
| OFI | Ouango Fitini |  | Côte d'Ivoire | + |
| SPY | San Pedro |  | Côte d'Ivoire | + |
| ZSS | Sassandra |  | Côte d'Ivoire | + |
| SEO | Séguéla |  | Côte d'Ivoire | + |
| TXU | Tabou |  | Côte d'Ivoire | + |
| TOZ | Touba |  | Côte d'Ivoire | + |
| ASK | Yamoussoukro |  | Côte d'Ivoire | + |
| BWK | Brač |  | Croatia | + |
| DBV | Dubrovnik |  | Croatia |  |
| LSZ | Mali Lošinj |  | Croatia | + |
| OSI | Osijek |  | Croatia | + |
| PUY | Pula |  | Croatia | + |
| RJK | Rijeka |  | Croatia | + |
| SPU | Split |  | Croatia |  |
| ZAD | Zadar |  | Croatia | + |
| ZAG | Zagreb |  | Croatia |  |
| BCA | Baracoa |  | Cuba |  |
| BYM | Bayamo |  | Cuba |  |
| CMW | Camaguey |  | Cuba |  |
| CCC | Cayo Coco |  | Cuba |  |
| CYO | Cayo Largo del Sur |  | Cuba |  |
| BWW | Cayo Santa Maria |  | Cuba | + |
| AVI | Ciego de Ávila |  | Cuba | + |
| CFG | Cienfuegos |  | Cuba |  |
| GAO | Guantánamo |  | Cuba | + |
| NBW | Guantanamo Bay |  | Cuba | + |
| HAV | Havana | La Havane | Cuba |  |
| UPB | Havana | La Havane | Cuba | + |
| HOG | Holguin | Holguín | Cuba |  |
| SZJ | Isla de la Juventud |  | Cuba | + |
| VTU | Las Tunas |  | Cuba |  |
| UMA | Maisí |  | Cuba | + |
| MZO | Manzanillo |  | Cuba |  |
| MJG | Mayajigua |  | Cuba | + |
| MOA | Moa |  | Cuba | + |
| GER | Nueva Gerona |  | Cuba |  |
| USS | Sancti Spiritus |  | Cuba | + |
| SNJ | Sandino |  | Cuba | + |
| SNU | Santa Clara |  | Cuba |  |
| SCU | Santiago de Cuba |  | Cuba |  |
| TND | Trinidad |  | Cuba |  |
| VRA | Varadero |  | Cuba |  |
| VRO | Varadero |  | Cuba | + |
| CUR | Curacao | Curaçao | Curaçao |  |
| AKT | Akrotiri |  | Cyprus | + |
| ECN | Ercan |  | Cyprus | + |
| GEC | Geçitkale |  | Cyprus | + |
| LCA | Larnaca |  | Cyprus |  |
| PFO | Paphos |  | Cyprus |  |
| BRQ | Brno |  | Czech Republic |  |
| JCL | České Budějovice |  | Czech Republic |  |
| ZBE | Dolní Benešov |  | Czech Republic | + |
| KLV | Karlovy Vary |  | Czech Republic |  |
| HRA | Mnichovo Hradiště |  | Czech Republic | + |
| OLO | Olomouc |  | Czech Republic | + |
| OSR | Ostrava |  | Czech Republic |  |
| PED | Pardubice |  | Czech Republic |  |
| PRG | Prague |  | Czech Republic |  |
| PRV | Přerov |  | Czech Republic | + |
| UHE | Uherské Hradiště |  | Czech Republic | + |
| VOD | Vodochody |  | Czech Republic | + |
| FDU | Bandundu |  | Democratic Republic of the Congo | + |
| BSU | Basankusu |  | Democratic Republic of the Congo | + |
| BAN | Basongo |  | Democratic Republic of the Congo | + |
| BNC | Beni |  | Democratic Republic of the Congo | + |
| BNB | Boende |  | Democratic Republic of the Congo | + |
| BOA | Boma |  | Democratic Republic of the Congo | + |
| BKY | Bukavu |  | Democratic Republic of the Congo | + |
| BMB | Bumba |  | Democratic Republic of the Congo | + |
| BUX | Bunia |  | Democratic Republic of the Congo | + |
| BZU | Buta |  | Democratic Republic of the Congo | + |
| RUE | Butembo |  | Democratic Republic of the Congo | + |
| BDT | Gbadolite |  | Democratic Republic of the Congo | + |
| GMA | Gemena |  | Democratic Republic of the Congo | + |
| GOM | Goma |  | Democratic Republic of the Congo | + |
| IDF | Idiofa |  | Democratic Republic of the Congo | + |
| IKL | Ikela |  | Democratic Republic of the Congo | + |
| PFR | Ilebo |  | Democratic Republic of the Congo | + |
| INO | Inongo |  | Democratic Republic of the Congo | + |
| IRP | Isiro |  | Democratic Republic of the Congo | + |
| KBO | Kabalo |  | Democratic Republic of the Congo | + |
| KBN | Kabinda |  | Democratic Republic of the Congo | + |
| FMI | Kalemie |  | Democratic Republic of the Congo | + |
| KLY | Kalima |  | Democratic Republic of the Congo | + |
| KMN | Kamina |  | Democratic Republic of the Congo | + |
| KGA | Kananga |  | Democratic Republic of the Congo | + |
| KNM | Kaniama |  | Democratic Republic of the Congo | + |
| KAP | Kapanga |  | Democratic Republic of the Congo | + |
| KEC | Kasenga |  | Democratic Republic of the Congo | + |
| KGN | Kasongo-Lunda |  | Democratic Republic of the Congo | + |
| KKW | Kikwit |  | Democratic Republic of the Congo | + |
| KIL | Kilwa |  | Democratic Republic of the Congo | + |
| KND | Kindu |  | Democratic Republic of the Congo | + |
| FIH | Kinshasa |  | Democratic Republic of the Congo | + |
| NLO | Kinshasa |  | Democratic Republic of the Congo | + |
| KRZ | Kiri |  | Democratic Republic of the Congo | + |
| FKI | Kisangani |  | Democratic Republic of the Congo | + |
| KWZ | Kolwezi |  | Democratic Republic of the Congo | + |
| KOO | Kongolo |  | Democratic Republic of the Congo | + |
| KLI | Kotakoli |  | Democratic Republic of the Congo | + |
| LIE | Libenge |  | Democratic Republic of the Congo | + |
| LIQ | Lisala |  | Democratic Republic of the Congo | + |
| LJA | Lodja |  | Democratic Republic of the Congo | + |
| FBM | Lubumbashi |  | Democratic Republic of the Congo | + |
| LZA | Luiza |  | Democratic Republic of the Congo | + |
| LZI | Luozi |  | Democratic Republic of the Congo | + |
| LBO | Lusambo |  | Democratic Republic of the Congo | + |
| MNO | Manono |  | Democratic Republic of the Congo | + |
| MSM | Masi Manimba |  | Democratic Republic of the Congo | + |
| MAT | Matadi |  | Democratic Republic of the Congo | + |
| MDK | Mbandaka |  | Democratic Republic of the Congo | + |
| MJM | Mbuji Mayi |  | Democratic Republic of the Congo | + |
| BDV | Moba |  | Democratic Republic of the Congo | + |
| MNB | Muanda |  | Democratic Republic of the Congo | + |
| MEW | Mweka |  | Democratic Republic of the Congo | + |
| NKL | N'kolo-Fuma |  | Democratic Republic of the Congo | + |
| NIO | Nioki |  | Democratic Republic of the Congo | + |
| PUN | Punia |  | Democratic Republic of the Congo | + |
| PWO | Pweto |  | Democratic Republic of the Congo | + |
| TSH | Tshikapa |  | Democratic Republic of the Congo | + |
| YAN | Yangambi |  | Democratic Republic of the Congo | + |
| AAL | Aalborg |  | Denmark |  |
| AAR | Aarhus |  | Denmark |  |
| BLL | Billund |  | Denmark |  |
| CPH | Copenhagen | Copenhague | Denmark |  |
| EBJ | Esbjerg |  | Denmark |  |
| KRP | Karup |  | Denmark |  |
| BYR | Læsø |  | Denmark | + |
| MRW | Maribo |  | Denmark | + |
| ODE | Odense |  | Denmark |  |
| RNN | Rønne |  | Denmark |  |
| RKE | Roskilde |  | Denmark |  |
| SGD | Sønderborg |  | Denmark |  |
| CNL | Sindal |  | Denmark | + |
| SQW | Skive |  | Denmark | + |
| STA | Skjern |  | Denmark | + |
| TED | Thisted |  | Denmark | + |
| SKS | Vojens |  | Denmark | + |
| AII | Ali-Sabieh |  | Djibouti | + |
| JIB | Djibouti |  | Djibouti | + |
| MHI | Moucha |  | Djibouti | + |
| OBC | Obock |  | Djibouti | + |
| TDJ | Tadjoura |  | Djibouti | + |
| DCF | Dominica | Dominique | Dominica | + |
| DOM | Dominica | Dominique | Dominica |  |
| BRX | Barahona |  | Dominican Republic |  |
| CBJ | Cabo Rojo |  | Dominican Republic | + |
| COZ | Costanza |  | Dominican Republic | + |
| JBQ | La Isabela |  | Dominican Republic |  |
| LRM | La Romana |  | Dominican Republic |  |
| POP | Puerto Plata |  | Dominican Republic |  |
| PUJ | Punta Cana |  | Dominican Republic |  |
| AZS | Samana |  | Dominican Republic |  |
| STI | Santiago |  | Dominican Republic |  |
| SDQ | Santo Domingo | Saint-Domingue | Dominican Republic |  |
| ATF | Ambato |  | Ecuador | + |
| BHA | Bahía de Caraquez |  | Ecuador | + |
| GPS | Baltra |  | Ecuador | + |
| OCC | Coca |  | Ecuador | + |
| CUE | Cuenca |  | Ecuador | + |
| ESM | Esmeraldas |  | Ecuador | + |
| GYE | Guayaquil |  | Ecuador |  |
| JIP | Jipijapa |  | Ecuador | + |
| LGQ | Lago Agrio |  | Ecuador | + |
| LTX | Latacunga |  | Ecuador | + |
| LOH | Loja |  | Ecuador | + |
| MRR | Macará |  | Ecuador | + |
| XMS | Macas |  | Ecuador | + |
| MEC | Manta |  | Ecuador | + |
| PVO | Portoviejo |  | Ecuador | + |
| PYO | Puerto Putumayo |  | Ecuador | + |
| IBB | Puerto Villamil |  | Ecuador | + |
| UIO | Quito |  | Ecuador |  |
| SNC | Salinas, Ecuador |  | Ecuador | + |
| SCY | San Cristóbal, Ecuador |  | Ecuador | + |
| ETR | Santa Rosa, Ecuador |  | Ecuador | + |
| MZD | Santiago de Méndez |  | Ecuador | + |
| PTZ | Shell Mera |  | Ecuador | + |
| SUQ | Sucúa |  | Ecuador | + |
| TSC | Taisha |  | Ecuador | + |
| TPC | Tarapoa |  | Ecuador | + |
| TNW | Tena |  | Ecuador | + |
| TPN | Tiputini |  | Ecuador | + |
| TUA | Tulcán |  | Ecuador | + |
| ABS | Abu Simbel |  | Egypt |  |
| SPX | Al Jiza |  | Egypt |  |
| HBE | Alexandria |  | Egypt |  |
| ASW | Aswan |  | Egypt |  |
| ATZ | Asyut |  | Egypt |  |
| ELT | At Tur |  | Egypt | + |
| EES | Berenice |  | Egypt | + |
| CAI | Cairo | Le Caire | Egypt |  |
| DAK | Dakhla Oases |  | Egypt | + |
| DBB | El Alamein |  | Egypt |  |
| AAC | El Arish |  | Egypt |  |
| RDL | El Hassana |  | Egypt | + |
| EGH | El Jora |  | Egypt | + |
| EMY | El Minya |  | Egypt | + |
| HRG | Hurghada |  | Egypt |  |
| UVL | Kharja Oases |  | Egypt | + |
| LXR | Luxor |  | Egypt |  |
| RMF | Marsa Alam |  | Egypt |  |
| MUH | Marsa Matruh |  | Egypt |  |
| CCE | New Cairo |  | Egypt |  |
| PSD | Port Said |  | Egypt |  |
| AUE | Ras Abu Rudeis |  | Egypt | + |
| SKV | Saint Catherine |  | Egypt | + |
| SSH | Sharm El Sheikh |  | Egypt |  |
| GSQ | Sharq El Owainat |  | Egypt | + |
| SQK | Sidi El Barrani |  | Egypt | + |
| SEW | Siwa Oasis |  | Egypt | + |
| HMB | Suhaj |  | Egypt |  |
| TCP | Taba |  | Egypt |  |
| ILS | San Salvador |  | El Salvador | + |
| SAL | San Salvador |  | El Salvador |  |
| NBN | Annobón |  | Equatorial Guinea | + |
| BSG | Bata |  | Equatorial Guinea | + |
| OCS | Corisco |  | Equatorial Guinea | + |
| SSG | Malabo |  | Equatorial Guinea | + |
| MDV | Médouneu |  | Equatorial Guinea | + |
| GEM | Mengomeyén |  | Equatorial Guinea | + |
| ASM | Asmara |  | Eritrea | + |
| ASA | Assab |  | Eritrea | + |
| MSW | Massawa |  | Eritrea | + |
| TES | Tessenei |  | Eritrea | + |
| KDL | Kärdla |  | Estonia | + |
| URE | Kuressaare |  | Estonia | + |
| EPU | Pärnu |  | Estonia | + |
| CHE | Tallinn |  | Estonia | + |
| TLL | Tallinn |  | Estonia |  |
| TAY | Tartu |  | Estonia | + |
| MTS | Manzini |  | Eswatini | + |
| SHO | Manzini |  | Eswatini | + |
| ADD | Addis Ababa | Addis-Abeba | Ethiopia |  |
| AMH | Arba Minch |  | Ethiopia | + |
| ASO | Asosa |  | Ethiopia | + |
| AXU | Axum |  | Ethiopia | + |
| BJR | Bahir Dar |  | Ethiopia | + |
| BEI | Beica |  | Ethiopia | + |
| DBM | Debre Markos |  | Ethiopia | + |
| DBT | Debre Tabor |  | Ethiopia | + |
| QHR | Debre Zeyit |  | Ethiopia | + |
| DEM | Dembidollo |  | Ethiopia | + |
| DSE | Dessie |  | Ethiopia | + |
| DIR | Dire Dawa |  | Ethiopia | + |
| FNH | Fincha |  | Ethiopia | + |
| GMB | Gambela |  | Ethiopia | + |
| GLC | Geladi |  | Ethiopia | + |
| GNN | Ghinnir |  | Ethiopia | + |
| GOB | Goba |  | Ethiopia | + |
| GDE | Gode |  | Ethiopia | + |
| GDQ | Gondar |  | Ethiopia | + |
| GOR | Gore |  | Ethiopia | + |
| AWA | Hawassa |  | Ethiopia | + |
| HUE | Humera |  | Ethiopia | + |
| JIJ | Jijiga |  | Ethiopia | + |
| JIM | Jimma |  | Ethiopia | + |
| BCO | Jinka |  | Ethiopia | + |
| ABK | Kebri Dahar |  | Ethiopia | + |
| LFO | Kelafo |  | Ethiopia | + |
| LLI | Lalibela |  | Ethiopia | + |
| MKS | Mekane Selam |  | Ethiopia | + |
| MQX | Mekele |  | Ethiopia | + |
| NDM | Mendi, Ethiopia |  | Ethiopia | + |
| ETE | Metema |  | Ethiopia | + |
| MTF | Mizan Teferi |  | Ethiopia | + |
| MYS | Moyale, Ethiopia |  | Ethiopia | + |
| EGL | Negele Borana |  | Ethiopia | + |
| NEJ | Nejo |  | Ethiopia | + |
| NEK | Nekemte |  | Ethiopia | + |
| MUJ | Omo |  | Ethiopia | + |
| PWI | Pawe |  | Ethiopia | + |
| SZE | Semera |  | Ethiopia | + |
| SKR | Shakiso |  | Ethiopia | + |
| HIL | Shilavo |  | Ethiopia | + |
| SHC | Shire |  | Ethiopia | + |
| SXU | Soddu |  | Ethiopia | + |
| TIE | Tippi |  | Ethiopia | + |
| TUJ | Tum |  | Ethiopia | + |
| WRA | Warder |  | Ethiopia | + |
| MPN | Mount Pleasant |  | Falkland Islands | + |
| PSY | Stanley |  | Falkland Islands | + |
| FAE | Faroe Islands | Îles Féroé | Faroe Islands |  |
| CST | Castaway Island |  | Fiji | + |
| ICI | Cicia |  | Fiji | + |
| KDV | Kadavu |  | Fiji | + |
| KXF | Koro Island |  | Fiji | + |
| KVU | Korolevu |  | Fiji | + |
| LBS | Labasa |  | Fiji | + |
| LKB | Lakeba Island |  | Fiji | + |
| LUC | Laucala |  | Fiji | + |
| LEV | Levuka |  | Fiji | + |
| PTF | Malolo Lailai Island |  | Fiji | + |
| MNF | Mana Island |  | Fiji | + |
| MFJ | Moala |  | Fiji | + |
| NAN | Nadi |  | Fiji |  |
| PHR | Nanuku |  | Fiji | + |
| BXL | Nanuya Lailai |  | Fiji | + |
| TTL | Nanuya Levu |  | Fiji | + |
| NGI | Ngau |  | Fiji | + |
| ONU | Ono-i-Lau |  | Fiji | + |
| RBI | Rabi |  | Fiji | + |
| RTA | Rotuma |  | Fiji | + |
| SVU | Savusavu |  | Fiji | + |
| SUV | Suva |  | Fiji | + |
| TVU | Taveuni |  | Fiji | + |
| VBV | Vanua Balavu |  | Fiji | + |
| VTF | Vatulele |  | Fiji | + |
| KAY | Wakaya |  | Fiji | + |
| YAS | Yasawa Island |  | Fiji | + |
| ENF | Enontekio |  | Finland |  |
| HEL | Helsinki |  | Finland |  |
| HEN | Helsinki |  | Finland | + |
| HYV | Hyvinkää |  | Finland | + |
| IVL | Ivalo |  | Finland |  |
| KEV | Jämsä |  | Finland | + |
| JOE | Joensuu |  | Finland |  |
| JYV | Jyväskylä |  | Finland |  |
| KAJ | Kajaani |  | Finland |  |
| KHJ | Kauhajoki |  | Finland | + |
| KAU | Kauhava |  | Finland | + |
| KEM | Kemi |  | Finland |  |
| KTQ | Kitee |  | Finland | + |
| KTT | Kittilä |  | Finland |  |
| KOK | Kokkola |  | Finland |  |
| KUO | Kuopio |  | Finland |  |
| KAO | Kuusamo |  | Finland |  |
| LPP | Lappeenranta |  | Finland |  |
| MHQ | Mariehamn |  | Finland |  |
| MIK | Mikkeli |  | Finland | + |
| OUL | Oulu |  | Finland |  |
| POR | Pori |  | Finland |  |
| RVN | Rovaniemi |  | Finland |  |
| SVL | Savonlinna |  | Finland |  |
| SJY | Seinäjoki |  | Finland | + |
| SOT | Sodankyla |  | Finland | + |
| TMP | Tampere |  | Finland |  |
| TKU | Turku |  | Finland |  |
| UTI | Utti |  | Finland | + |
| VAA | Vaasa |  | Finland |  |
| VRK | Varkaus |  | Finland | + |
| YLI | Ylivieska |  | Finland | + |
| AGF | Agen |  | France | + |
| AJA | Ajaccio |  | France |  |
| BYF | Albert |  | France | + |
| LBI | Albi |  | France | + |
| AHZ | Alpe d'Huez |  | France | + |
| ANE | Angers |  | France | + |
| ANG | Angoulême |  | France | + |
| NCY | Annecy |  | France |  |
| OBS | Ardèche |  | France | + |
| JAH | Aubagne |  | France | + |
| AUR | Aurillac |  | France |  |
| AUF | Auxerre |  | France | + |
| AVN | Avignon |  | France |  |
| BAE | Barcelonnette |  | France | + |
| BSL | Basel | Bâle | France |  |
| BIA | Bastia |  | France |  |
| BVA | Beauvais |  | France |  |
| BIC | Belle-Île |  | France | + |
| EGC | Bergerac |  | France |  |
| BZR | Béziers |  | France |  |
| BIQ | Biarritz |  | France |  |
| BOD | Bordeaux |  | France |  |
| BOU | Bourges |  | France | + |
| BES | Brest |  | France |  |
| BVE | Brive |  | France |  |
| CFR | Caen |  | France |  |
| ZAO | Cahors |  | France | + |
| CQF | Calais |  | France | + |
| CLY | Calvi |  | France |  |
| CEQ | Cannes |  | France | + |
| CCF | Carcassonne |  | France |  |
| DCM | Castres |  | France |  |
| VAF | Chabeuil |  | France | + |
| XCR | Châlons-en-Champagne |  | France |  |
| CMF | Chambéry |  | France |  |
| VHY | Charmeil |  | France | + |
| CHR | Châteauroux |  | France | + |
| CER | Cherbourg |  | France | + |
| CET | Cholet |  | France | + |
| CFE | Clermont-Ferrand |  | France |  |
| CNG | Cognac |  | France | + |
| CMR | Colmar |  | France | + |
| CSF | Creil |  | France | + |
| DOL | Deauville |  | France |  |
| DPE | Dieppe |  | France | + |
| DIJ | Dijon |  | France |  |
| DNR | Dinard |  | France |  |
| DLE | Dole |  | France |  |
| EPL | Épinal |  | France | + |
| EVX | Fauville |  | France | + |
| FSC | Figari |  | France |  |
| GAT | Gap |  | France | + |
| GFR | Granville |  | France | + |
| GNB | Grenoble |  | France |  |
| IDY | Île d'Yeu |  | France | + |
| LBY | La Baule-Escoublac |  | France | + |
| EDM | La Roche-sur-Yon |  | France | + |
| LRH | La Rochelle |  | France |  |
| LDV | Landivisiau |  | France | + |
| LAI | Lannion |  | France | + |
| LVA | Laval |  | France | + |
| CTT | Le Castellet |  | France | + |
| LEH | Le Havre |  | France | + |
| LME | Le Mans |  | France |  |
| LPY | Le Puy |  | France | + |
| LTQ | Le Touquet |  | France | + |
| MFX | Les Allues |  | France | + |
| LSO | Les Sables-d'Olonne |  | France | + |
| LIL | Lille |  | France |  |
| LIG | Limoges |  | France |  |
| LRT | Lorient |  | France |  |
| LYN | Lyon |  | France | + |
| LYS | Lyon |  | France |  |
| MRS | Marseille |  | France |  |
| MVV | Megève |  | France | + |
| MEN | Mende |  | France | + |
| HZB | Merville |  | France | + |
| ETZ | Metz |  | France |  |
| MCU | Montluçon |  | France | + |
| MPL | Montpellier |  | France |  |
| MXN | Morlaix |  | France | + |
| ENC | Nancy |  | France | + |
| NTE | Nantes |  | France |  |
| NVS | Nevers |  | France | + |
| NCE | Nice |  | France |  |
| FNI | Nîmes |  | France |  |
| NIT | Niort |  | France | + |
| ORE | Orléans |  | France | + |
| OUI | Ouessant |  | France | + |
| CDG | Paris · Charles de Gaulle | Paris · Charles-de-Gaulle | France |  |
| LBG | Paris · Le Bourget |  | France |  |
| ORY | Paris · Orly |  | France |  |
| PUF | Pau Pyrénées |  | France |  |
| PGX | Périgueux |  | France | + |
| PGF | Perpignan |  | France |  |
| PIS | Poitiers |  | France |  |
| POX | Pontoise |  | France | + |
| PRP | Propriano |  | France | + |
| UIP | Quimper |  | France | + |
| RNS | Rennes |  | France |  |
| RNE | Roanne |  | France | + |
| RCO | Rochefort |  | France | + |
| RDZ | Rodez |  | France |  |
| URO | Rouen |  | France | + |
| RYN | Royan |  | France | + |
| CVF | Saint-Bon |  | France | + |
| SBK | Saint-Brieuc |  | France | + |
| SCP | Saint-Crépin |  | France | + |
| EBU | Saint-Étienne |  | France | + |
| SNR | Saint-Nazaire |  | France |  |
| LTT | Saint-Tropez |  | France | + |
| SYT | Saint-Yan |  | France | + |
| SOZ | Solenzara |  | France | + |
| SXB | Strasbourg |  | France |  |
| LDE | Tarbes |  | France |  |
| TLN | Toulon |  | France |  |
| TLS | Toulouse |  | France |  |
| TUF | Tours |  | France |  |
| TNF | Toussus-le-Noble |  | France | + |
| VNE | Vannes |  | France | + |
| VIY | Vélizy-Villacoublay |  | France | + |
| OYC | Camopi |  | French Guiana | + |
| CAY | Cayenne |  | French Guiana | + |
| GSI | Grand-Santi |  | French Guiana | + |
| MPY | Maripasoula |  | French Guiana | + |
| REI | Régina, French Guiana |  | French Guiana | + |
| OYP | Saint-Georges |  | French Guiana | + |
| LDX | Saint-Laurent-du-Maroni |  | French Guiana | + |
| XAU | Saül |  | French Guiana | + |
| AHE | Ahe |  | French Polynesia | + |
| AAA | Anaa |  | French Polynesia | + |
| APK | Apataki |  | French Polynesia | + |
| RKA | Aratika |  | French Polynesia | + |
| AXR | Arutua |  | French Polynesia | + |
| BOB | Bora Bora |  | French Polynesia | + |
| FAC | Faaite |  | French Polynesia | + |
| FHZ | Fakahina |  | French Polynesia | + |
| FAV | Fakarava |  | French Polynesia | + |
| FGU | Fangatau |  | French Polynesia | + |
| GMR | Gambier Islands |  | French Polynesia | + |
| HOI | Hao |  | French Polynesia | + |
| HHZ | Hikueru |  | French Polynesia | + |
| AUQ | Hiva Oa |  | French Polynesia | + |
| HUH | Huahine |  | French Polynesia | + |
| KXU | Katiu |  | French Polynesia | + |
| KHZ | Kauehi |  | French Polynesia | + |
| KKR | Kaukura |  | French Polynesia | + |
| MKP | Makemo |  | French Polynesia | + |
| XMH | Manihi |  | French Polynesia | + |
| MVT | Mataiva |  | French Polynesia | + |
| MAU | Maupiti |  | French Polynesia | + |
| MOZ | Moorea |  | French Polynesia | + |
| UOA | Moruroa |  | French Polynesia | + |
| NAU | Napuka Island |  | French Polynesia | + |
| NIU | Niau |  | French Polynesia | + |
| NHV | Nuku Hiva |  | French Polynesia | + |
| NUK | Nukutavake |  | French Polynesia | + |
| NKP | Nukutepipi |  | French Polynesia | + |
| PPT | Papeete |  | French Polynesia |  |
| PKP | Puka Puka |  | French Polynesia | + |
| PUK | Pukaruha |  | French Polynesia | + |
| RFP | Raiatea |  | French Polynesia | + |
| RVV | Raivavae |  | French Polynesia | + |
| RGI | Rangiroa |  | French Polynesia | + |
| RRR | Raroia |  | French Polynesia | + |
| REA | Reao |  | French Polynesia | + |
| RMT | Rimatara |  | French Polynesia | + |
| RUR | Rurutu |  | French Polynesia | + |
| TKP | Takapoto |  | French Polynesia | + |
| TKX | Takaroa |  | French Polynesia | + |
| TJN | Takume |  | French Polynesia | + |
| TKV | Tatakoto |  | French Polynesia | + |
| TTI | Tetiaroa |  | French Polynesia | + |
| TIH | Tikehau |  | French Polynesia | + |
| TUB | Tubuai |  | French Polynesia | + |
| TPX | Tupai |  | French Polynesia | + |
| ZTA | Tureia |  | French Polynesia | + |
| UAH | Ua Huka |  | French Polynesia | + |
| UAP | Ua Pou |  | French Polynesia | + |
| VHZ | Vahitahi |  | French Polynesia | + |
| AKE | Akieni |  | Gabon | + |
| BMM | Bitam |  | Gabon | + |
| BGB | Booue |  | Gabon | + |
| FOU | Fougamou |  | Gabon | + |
| MVB | Franceville |  | Gabon | + |
| GAX | Gamba |  | Gabon | + |
| IGE | Iguela |  | Gabon | + |
| KOU | Koulamoutou |  | Gabon | + |
| LBQ | Lambarene |  | Gabon | + |
| LTL | Lastourville |  | Gabon | + |
| LEO | Lekoni |  | Gabon | + |
| LBV | Libreville |  | Gabon | + |
| MBC | M'bigou |  | Gabon | + |
| MKU | Makokou |  | Gabon | + |
| MYB | Mayumba |  | Gabon | + |
| MKB | Mekambo |  | Gabon | + |
| GIM | Miele Mimbale |  | Gabon | + |
| MVX | Minvoul |  | Gabon | + |
| MZC | Mitzic |  | Gabon | + |
| MGX | Moabi |  | Gabon | + |
| MFF | Moanda |  | Gabon | + |
| MJL | Mouila |  | Gabon | + |
| KDJ | N'djolé |  | Gabon | + |
| KDN | Ndende |  | Gabon | + |
| NKA | Ntoum |  | Gabon | + |
| OKN | Okondja |  | Gabon | + |
| OMB | Omboue |  | Gabon | + |
| OYE | Oyem |  | Gabon | + |
| POG | Port Gentil | Port-Gentil | Gabon | + |
| TCH | Tchibanga |  | Gabon | + |
| AWE | Wonga Wongué |  | Gabon | + |
| BJL | Banjul |  | Gambia | + |
| BUS | Batumi | Batoumi | Georgia | + |
| KUT | Kutaisi | Koutaïssi | Georgia | + |
| SUI | Sukhumi | Soukhoumi | Georgia | + |
| TBS | Tbilisi |  | Georgia |  |
| AAH | Aachen |  | Germany | + |
| AOC | Altenburg |  | Germany | + |
| RBM | Atting |  | Germany | + |
| AGB | Augsburg |  | Germany | + |
| BMR | Baltrum |  | Germany | + |
| BBH | Barth |  | Germany | + |
| BYU | Bayreuth |  | Germany | + |
| BER | Berlin |  | Germany |  |
| BFE | Bielefeld |  | Germany | + |
| BBJ | Bitburg |  | Germany | + |
| BMK | Borkum |  | Germany | + |
| BWE | Braunschweig |  | Germany | + |
| BRE | Bremen |  | Germany |  |
| VAC | Cloppenburg |  | Germany | + |
| CGN | Cologne |  | Germany |  |
| FCN | Cuxhaven |  | Germany |  |
| DTM | Dortmund |  | Germany |  |
| GTI | Dreschvitz |  | Germany | + |
| DRS | Dresden |  | Germany |  |
| DUS | Dusseldorf |  | Germany |  |
| URD | Ebermannstadt |  | Germany | + |
| EIB | Eisenach |  | Germany | + |
| EME | Emden |  | Germany | + |
| ERF | Erfurt |  | Germany |  |
| ESS | Essen |  | Germany | + |
| FLF | Flensburg |  | Germany | + |
| OHR | Föhr |  | Germany | + |
| FRA | Frankfurt |  | Germany |  |
| HHN | Frankfurt am Main |  | Germany |  |
| FDH | Friedrichshafen |  | Germany |  |
| FRZ | Fritzlar |  | Germany | + |
| GKE | Geilenkirchen |  | Germany | + |
| GHF | Giebelstadt |  | Germany | + |
| HAM | Hamburg |  | Germany |  |
| XFW | Hamburg |  | Germany | + |
| HAJ | Hannover |  | Germany |  |
| CSO | Hecklingen |  | Germany | + |
| HEI | Heide |  | Germany | + |
| HGL | Helgoland |  | Germany | + |
| HDF | Heringsdorf |  | Germany |  |
| HOQ | Hof |  | Germany | + |
| IZE | Hohenlockstedt |  | Germany | + |
| QHU | Husum |  | Germany | + |
| ILH | Illesheim |  | Germany | + |
| JUI | Juist |  | Germany | + |
| FKB | Karlsruhe |  | Germany |  |
| KSF | Kassel | Cassel | Germany |  |
| KEL | Kiel |  | Germany | + |
| KZG | Kitzingen |  | Germany | + |
| KOQ | Köthen |  | Germany | + |
| RLG | Laage |  | Germany |  |
| LHA | Lahr |  | Germany | + |
| LGO | Langeoog |  | Germany | + |
| REB | Lärz |  | Germany | + |
| LEJ | Leipzig |  | Germany |  |
| LBC | Lübeck |  | Germany |  |
| ZOE | Ludwigshafen |  | Germany | + |
| IGS | Manching |  | Germany | + |
| MHG | Mannheim |  | Germany |  |
| FMM | Memmingen |  | Germany |  |
| MGL | Mönchengladbach |  | Germany | + |
| MUC | Munich |  | Germany |  |
| FMO | Münster |  | Germany |  |
| EUM | Neumünster |  | Germany | + |
| NOD | Norddeich |  | Germany | + |
| NRD | Norderney |  | Germany | + |
| NUE | Nuremberg |  | Germany |  |
| OBF | Oberpfaffenhofen |  | Germany | + |
| PAD | Paderborn |  | Germany |  |
| PEF | Peenemünde |  | Germany | + |
| RMS | Ramstein |  | Germany | + |
| IES | Riesa |  | Germany | + |
| SCN | Saarbrücken |  | Germany |  |
| PSH | Sankt Peter-Ording |  | Germany | + |
| WBG | Schleswig |  | Germany | + |
| SGE | Siegen |  | Germany | + |
| SPM | Spangdahlem |  | Germany | + |
| STR | Stuttgart |  | Germany |  |
| GWT | Sylt |  | Germany |  |
| FNB | Trollenhagen |  | Germany | + |
| AGE | Wangerooge |  | Germany | + |
| NRN | Weeze |  | Germany |  |
| WIE | Wiesbaden |  | Germany | + |
| WVN | Wilhelmshaven |  | Germany | + |
| ZQW | Zweibrücken |  | Germany | + |
| ACC | Accra |  | Ghana |  |
| KMS | Kumasi |  | Ghana | + |
| TKD | Sekondi-Takoradi |  | Ghana | + |
| NYI | Sunyani |  | Ghana | + |
| TML | Tamale |  | Ghana | + |
| WZA | Wa |  | Ghana | + |
| GIB | Gibraltar |  | Gibraltar |  |
| AXD | Alexandroupolis |  | Greece |  |
| PYR | Andravida |  | Greece | + |
| JTY | Astypalaia |  | Greece | + |
| ATH | Athens | Athènes | Greece |  |
| CHQ | Chania | La Canée | Greece |  |
| JKH | Chios Island |  | Greece |  |
| CFU | Corfu |  | Greece |  |
| HER | Heraklion | Héraklion | Greece |  |
| JIK | Ikaria |  | Greece | + |
| IOA | Ioannina |  | Greece |  |
| KLX | Kalamata |  | Greece |  |
| JKL | Kalymnos |  | Greece | + |
| AOK | Karpathos Island |  | Greece |  |
| KSJ | Kasos |  | Greece | + |
| KZS | Kastelorizo |  | Greece | + |
| KSO | Kastoria |  | Greece | + |
| KVA | Kavala |  | Greece |  |
| EFL | Kefallinia Island |  | Greece |  |
| KIT | Kithira |  | Greece | + |
| KGS | Kos Island |  | Greece |  |
| KZI | Kozani |  | Greece |  |
| LRA | Larissa |  | Greece | + |
| LRS | Leros |  | Greece | + |
| LXS | Limnos |  | Greece | + |
| MLO | Milos |  | Greece | + |
| JMK | Mykonos |  | Greece |  |
| MJT | Mytilene |  | Greece |  |
| JNX | Naxos |  | Greece | + |
| VOL | Nea Anchialos |  | Greece |  |
| PAS | Paros |  | Greece | + |
| GPA | Patras |  | Greece |  |
| PVK | Preveza |  | Greece |  |
| RHO | Rhodes |  | Greece |  |
| SMI | Samos Island |  | Greece |  |
| JTR | Santorini Island |  | Greece |  |
| JSH | Sitia | Sitía | Greece |  |
| JSI | Skiathos |  | Greece |  |
| SKU | Skiros |  | Greece | + |
| SPJ | Sparti |  | Greece | + |
| JSY | Syros |  | Greece | + |
| SKG | Thessaloniki | Thessalonique | Greece |  |
| ZTH | Zakynthos |  | Greece |  |
| AOQ | Aappilattoq |  | Greenland | + |
| QUV | Aappilattoq |  | Greenland | + |
| JEG | Aasiaat |  | Greenland | + |
| QCU | Akunnaaq |  | Greenland | + |
| LLU | Alluitsup Paa |  | Greenland | + |
| QUW | Ammassivik |  | Greenland | + |
| JRK | Arsuk |  | Greenland | + |
| QGQ | Attu |  | Greenland | + |
| QFG | Eqalugaarsuit |  | Greenland | + |
| QFX | Igaliku |  | Greenland | + |
| QFI | Iginniarfik |  | Greenland | + |
| QJI | Ikamiut |  | Greenland | + |
| IKE | Ikerasak |  | Greenland | + |
| QRY | Ikerassaarsuk |  | Greenland | + |
| XIQ | Ilimanaq |  | Greenland | + |
| IOT | Illorsuit |  | Greenland | + |
| JAV | Ilulissat |  | Greenland | + |
| IUI | Innarsuit |  | Greenland | + |
| IOQ | Isortoq |  | Greenland | + |
| OBY | Ittoqqortoormiit |  | Greenland | + |
| QPW | Kangaatsiaq |  | Greenland | + |
| SFJ | Kangerlussuaq |  | Greenland |  |
| KGQ | Kangersuatsiaq |  | Greenland | + |
| JGR | Kangilinnguit |  | Greenland | + |
| QJE | Kitsissuarsuit |  | Greenland | + |
| KHQ | Kullorsuaq |  | Greenland | + |
| KUS | Kulusuk |  | Greenland | + |
| KUZ | Kuummiut |  | Greenland | + |
| JSU | Maniitsoq |  | Greenland | + |
| JNN | Nanortalik |  | Greenland | + |
| JNS | Narsaq |  | Greenland | + |
| QFN | Narsarmijit |  | Greenland | + |
| UAK | Narsarsuaq |  | Greenland | + |
| CNP | Nerlerit Inaat |  | Greenland | + |
| NIQ | Niaqornat |  | Greenland | + |
| JUU | Nuugaatsiaq |  | Greenland | + |
| GOH | Nuuk |  | Greenland | + |
| NSQ | Nuussuaq |  | Greenland | + |
| JFR | Paamiut |  | Greenland | + |
| THU | Pituffik |  | Greenland | + |
| NAQ | Qaanaaq |  | Greenland | + |
| JQA | Qaarsut |  | Greenland | + |
| JJU | Qaqortoq |  | Greenland | + |
| JCH | Qasigiannguit |  | Greenland | + |
| QJH | Qassimiut |  | Greenland | + |
| PQT | Qeqertaq |  | Greenland | + |
| JGO | Qeqertarsuaq |  | Greenland | + |
| QOQ | Saarloq |  | Greenland | + |
| SAE | Saattut |  | Greenland | + |
| SVR | Savissivik |  | Greenland | + |
| SGG | Sermiligaaq |  | Greenland | + |
| SRK | Siorapaluk |  | Greenland | + |
| JHS | Sisimiut |  | Greenland | + |
| AGM | Tasiilaq |  | Greenland | + |
| XEQ | Tasiusak |  | Greenland | + |
| TQA | Tasiusaq |  | Greenland | + |
| TQI | Tiniteqilaaq |  | Greenland | + |
| JUK | Ukkusissat |  | Greenland | + |
| JUV | Upernavik |  | Greenland | + |
| UMD | Uummannaq |  | Greenland | + |
| CRU | Carriacou |  | Grenada | + |
| GND | Grenada |  | Grenada |  |
| BBR | Basse-Terre |  | Guadeloupe | + |
| DSD | La Désirade |  | Guadeloupe | + |
| LSS | Les Saintes |  | Guadeloupe | + |
| GBJ | Marie-Galante |  | Guadeloupe | + |
| PTP | Pointe-à-Pitre |  | Guadeloupe |  |
| SFC | Saint-François |  | Guadeloupe | + |
| GUM | Guam |  | Guam |  |
| UAM | Yigo |  | Guam | + |
| CMM | Carmelita |  | Guatemala | + |
| CIQ | Chiquimula |  | Guatemala | + |
| CTF | Coatepeque |  | Guatemala | + |
| CBV | Cobán |  | Guatemala | + |
| DON | Dos Lagunas |  | Guatemala | + |
| EMR | El Mirador |  | Guatemala | + |
| ENJ | El Naranjo |  | Guatemala | + |
| GUA | Guatemala City | Guatemala | Guatemala |  |
| HUG | Huehuetenango |  | Guatemala | + |
| PCG | Paso Caballos |  | Guatemala | + |
| PKJ | Playa Grande |  | Guatemala | + |
| PON | Poptún |  | Guatemala | + |
| PBR | Puerto Barrios |  | Guatemala |  |
| GSJ | Puerto San José |  | Guatemala | + |
| AAZ | Quetzaltenango |  | Guatemala | + |
| RER | Retalhuleu |  | Guatemala |  |
| LCF | Rio Dulce |  | Guatemala | + |
| RUV | Rubelsanto |  | Guatemala | + |
| FRS | San Benito |  | Guatemala |  |
| AQB | Santa Cruz del Quiché |  | Guatemala | + |
| UAX | Uaxactun |  | Guatemala | + |
| ACI | Alderney |  | Guernsey | + |
| GCI | Guernsey | Guernesey | Guernsey |  |
| BKJ | Boké |  | Guinea | + |
| CKY | Conakry |  | Guinea | + |
| FAA | Faranah |  | Guinea | + |
| FIG | Fria |  | Guinea | + |
| KNN | Kankan |  | Guinea | + |
| KSI | Kissidougou |  | Guinea | + |
| SBI | Koundara |  | Guinea | + |
| LEK | Labé |  | Guinea | + |
| MCA | Macenta |  | Guinea | + |
| NZE | Nzérékoré |  | Guinea | + |
| GII | Siguiri |  | Guinea | + |
| OXB | Bissau |  | Guinea-Bissau | + |
| BQE | Bubaque |  | Guinea-Bissau | + |
| AHL | Aishalton |  | Guyana | + |
| NAI | Annai |  | Guyana | + |
| BMJ | Baramita |  | Guyana | + |
| GFO | Bartica |  | Guyana | + |
| GEO | Georgetown |  | Guyana |  |
| OGL | Georgetown |  | Guyana | + |
| IMB | Imbaimadai |  | Guyana | + |
| KAI | Kaieteur Falls |  | Guyana | + |
| KAR | Kamarang |  | Guyana | + |
| KRM | Karanambo |  | Guyana | + |
| KRG | Karasabai |  | Guyana | + |
| KTO | Kato |  | Guyana | + |
| KKG | Konawaruk |  | Guyana | + |
| BCG | Kumaka |  | Guyana | + |
| LTM | Lethem |  | Guyana | + |
| LUB | Lumid Pau |  | Guyana | + |
| USI | Mabaruma |  | Guyana | + |
| MHA | Mahdia |  | Guyana | + |
| VEG | Maikwak |  | Guyana | + |
| MWJ | Matthews Ridge |  | Guyana | + |
| MYM | Monkey Mountain |  | Guyana | + |
| QSX | New Amsterdam |  | Guyana | + |
| ORJ | Orinduik |  | Guyana | + |
| PMT | Paramakatoi |  | Guyana | + |
| PRR | Paruima |  | Guyana | + |
| PIQ | Pipillipai |  | Guyana | + |
| PKM | Port Kaituma |  | Guyana | + |
| SDC | Sand Creek |  | Guyana | + |
| SKM | Skeldon |  | Guyana | + |
| CAP | Cap-Haïtien |  | Haiti |  |
| JAK | Jacmel |  | Haiti | + |
| JEE | Jérémie |  | Haiti | + |
| CYA | Les Cayes |  | Haiti |  |
| PAP | Port-au-Prince |  | Haiti | + |
| PAX | Port-de-Paix |  | Haiti | + |
| AHS | Ahuas |  | Honduras | + |
| BHG | Brus Laguna |  | Honduras | + |
| CDD | Cauquira |  | Honduras | + |
| RUY | Copán Ruinas |  | Honduras | + |
| CYL | Coyoles |  | Honduras | + |
| CAA | El Aguacate |  | Honduras | + |
| EDQ | Erandique |  | Honduras | + |
| GAC | Gracias |  | Honduras | + |
| GJA | Guanaja |  | Honduras | + |
| IRN | Iriona |  | Honduras | + |
| JUT | Jutigalpa |  | Honduras | + |
| LCE | La Ceiba |  | Honduras | + |
| LEZ | La Esperanza |  | Honduras | + |
| LLH | La Lima |  | Honduras | + |
| LUI | La Unión |  | Honduras | + |
| LMH | Limón, Honduras |  | Honduras | + |
| OAN | Olanchito |  | Honduras | + |
| PCH | Palacios, Honduras |  | Honduras | + |
| PEU | Puerto Lempira |  | Honduras | + |
| RTB | Roatan | Roatán | Honduras |  |
| SAP | San Pedro Sula |  | Honduras |  |
| SCD | Sulaco |  | Honduras | + |
| TGU | Tegucigalpa |  | Honduras | + |
| XPL | Tegucigalpa |  | Honduras |  |
| TEA | Tela |  | Honduras | + |
| TCF | Tocoa |  | Honduras | + |
| TJI | Trujillo, Honduras |  | Honduras | + |
| UII | Utila |  | Honduras | + |
| ORO | Yoro |  | Honduras | + |
| HHP | Hong Kong |  | Hong Kong | + |
| HKG | Hong Kong |  | Hong Kong |  |
| BUD | Budapest |  | Hungary |  |
| DEB | Debrecen |  | Hungary |  |
| PEV | Pécs |  | Hungary |  |
| SOB | Sármellék |  | Hungary |  |
| AEY | Akureyri |  | Iceland |  |
| BIU | Bildudalur |  | Iceland | + |
| BLO | Blönduós |  | Iceland | + |
| BGJ | Borgarfjörður Eystri |  | Iceland | + |
| BXV | Breiðdalsvík |  | Iceland | + |
| DJU | Djúpivogur |  | Iceland | + |
| EGS | Egilsstaðir |  | Iceland |  |
| FAG | Fagurhólsmýri |  | Iceland | + |
| GJR | Gjögur |  | Iceland | + |
| GRY | Grímsey |  | Iceland |  |
| GUU | Grundarfjörður |  | Iceland | + |
| HFN | Höfn |  | Iceland |  |
| HVK | Hólmavík |  | Iceland | + |
| HZK | Húsavík |  | Iceland | + |
| TEY | Þingeyri |  | Iceland | + |
| IFJ | Ísafjörður |  | Iceland |  |
| OPA | Kópasker |  | Iceland | + |
| MVA | Myvatn |  | Iceland | + |
| NOR | Norðfjörður |  | Iceland | + |
| THO | Þórshöfn |  | Iceland | + |
| RFN | Raufarhöfn |  | Iceland | + |
| RHA | Reykhólar |  | Iceland | + |
| KEF | Reykjavik |  | Iceland |  |
| RKV | Reykjavík |  | Iceland |  |
| OLI | Rif |  | Iceland | + |
| SAK | Sauðárkrókur |  | Iceland | + |
| SIJ | Siglufjörður |  | Iceland | + |
| SYK | Stykkishólmur |  | Iceland | + |
| VEY | Vestmannaeyjar |  | Iceland | + |
| VPN | Vopnafjörður |  | Iceland |  |
| IXA | Agartala |  | India |  |
| AGX | Agatti |  | India |  |
| AGR | Agra |  | India |  |
| AMD | Ahmedabad |  | India |  |
| AJL | Aizawl |  | India |  |
| KQH | Ajmer |  | India |  |
| AKD | Akola |  | India | + |
| HRH | Aligarh |  | India | + |
| IXD | Allahabad |  | India |  |
| IXV | Along |  | India | + |
| AHA | Ambikapur |  | India |  |
| AVR | Amravati |  | India | + |
| ATQ | Amritsar |  | India |  |
| IXU | Aurangabad |  | India |  |
| AZH | Azamgarh |  | India | + |
| RGH | Balurghat |  | India | + |
| BLR | Bangalore |  | India |  |
| BEK | Bareilly |  | India |  |
| BUP | Bathinda |  | India | + |
| IXG | Belgaum |  | India |  |
| BEP | Bellary |  | India | + |
| BHU | Bhavnagar |  | India |  |
| UKE | Bhawanipatna |  | India |  |
| BHO | Bhopal |  | India |  |
| BBI | Bhubaneswar |  | India |  |
| BHJ | Bhuj |  | India |  |
| IXX | Bidar |  | India | + |
| BKB | Bikaner |  | India | + |
| PAB | Bilaspur |  | India |  |
| CCJ | Calicut |  | India |  |
| CBD | Car Nicobar |  | India | + |
| IXC | Chandigarh |  | India |  |
| MAA | Chennai |  | India |  |
| CWK | Chitrakoot |  | India | + |
| CJB | Coimbatore |  | India |  |
| COH | Cooch Behar |  | India | + |
| NMB | Daman |  | India | + |
| DEP | Daporijo |  | India | + |
| DBR | Darbhanga |  | India |  |
| DPP | Datia |  | India | + |
| DED | Dehradun |  | India |  |
| DEL | Delhi | New Delhi | India |  |
| DGH | Deoghar |  | India | + |
| DBD | Dhanbad |  | India | + |
| DIB | Dibrugarh |  | India |  |
| DMU | Dimapur |  | India |  |
| DIU | Diu |  | India | + |
| RDP | Durgapur |  | India |  |
| AYJ | Faizabad |  | India |  |
| GAY | Gaya |  | India |  |
| HDO | Ghaziabad |  | India | + |
| GDB | Gondia |  | India |  |
| GOP | Gorakhpur |  | India |  |
| GUX | Guna |  | India | + |
| GAU | Guwahati |  | India |  |
| GWL | Gwalior |  | India |  |
| HWR | Halwara |  | India |  |
| HSS | Hisar |  | India |  |
| HGI | Hollongi |  | India |  |
| HBX | Hubballi |  | India |  |
| BPM | Hyderabad |  | India | + |
| HYD | Hyderabad |  | India |  |
| IMF | Imphal |  | India |  |
| IDR | Indore |  | India |  |
| JLR | Jabalpur |  | India |  |
| JGB | Jagdalpur |  | India | + |
| JAI | Jaipur |  | India |  |
| JSA | Jaisalmer |  | India |  |
| AIP | Jalandhar |  | India | + |
| JLG | Jalgaon |  | India | + |
| IXJ | Jammu |  | India |  |
| JGA | Jamnagar |  | India |  |
| IXW | Jamshedpur |  | India | + |
| PYB | Jeypore |  | India | + |
| JRG | Jharsuguda |  | India | + |
| JDH | Jodhpur |  | India |  |
| JRH | Jorhat |  | India |  |
| CDP | Kadapa |  | India |  |
| IXH | Kailashahar |  | India | + |
| GBI | Kalaburagi |  | India | + |
| IXY | Kandla |  | India |  |
| DHM | Kangra |  | India |  |
| CNN | Kannur |  | India |  |
| KNU | Kanpur |  | India |  |
| IXK | Keshod |  | India |  |
| HJR | Khajuraho |  | India |  |
| IXN | Khowai |  | India | + |
| COK | Kochi |  | India |  |
| KLH | Kolhapur |  | India |  |
| CCU | Kolkata |  | India |  |
| KTU | Kota |  | India | + |
| KUU | Kullu |  | India |  |
| KJB | Kurnool |  | India |  |
| KBK | Kushinagar |  | India | + |
| LTU | Latur |  | India |  |
| IXL | Leh |  | India |  |
| IXI | Lilabari |  | India |  |
| LKO | Lucknow |  | India |  |
| LUH | Ludhiana |  | India | + |
| IXM | Madurai |  | India |  |
| LDA | Malda |  | India | + |
| IXE | Mangaluru |  | India |  |
| IXQ | Manik Bhandar |  | India | + |
| GOX | Mopa |  | India |  |
| MZS | Moradabad |  | India |  |
| BOM | Mumbai |  | India |  |
| MZU | Muzaffarpur |  | India | + |
| MYQ | Mysore |  | India |  |
| NAG | Nagpur |  | India |  |
| NDC | Nanded |  | India |  |
| ISK | Nashik |  | India |  |
| NMI | Navi Mumbai |  | India |  |
| NVY | Neyveli |  | India | + |
| DXN | Noida |  | India | + |
| PYG | Pakyong |  | India | + |
| PGH | Pantnagar |  | India |  |
| IXT | Pasighat |  | India | + |
| IXP | Pathankot |  | India |  |
| PAT | Patna |  | India |  |
| PBD | Porbandar |  | India |  |
| IXZ | Port Blair |  | India |  |
| PNY | Puducherry |  | India |  |
| PNQ | Pune |  | India |  |
| PUT | Puttaparthi |  | India | + |
| RPR | Raipur |  | India |  |
| RJA | Rajahmundry |  | India |  |
| HSR | Rajkot |  | India |  |
| RAJ | Rajkot |  | India | + |
| RJI | Rajouri |  | India | + |
| RMD | Ramagundam |  | India | + |
| IXR | Ranchi |  | India |  |
| RTC | Ratnagiri |  | India | + |
| REW | Rewa |  | India |  |
| RRK | Rourkela |  | India | + |
| RUP | Rupsi |  | India | + |
| SXV | Salem, India |  | India | + |
| TNI | Satna |  | India | + |
| SWN | Sherpur Naqeebpur |  | India | + |
| SHL | Shillong |  | India |  |
| SLV | Shimla |  | India | + |
| SAG | Shirdi |  | India |  |
| RQY | Shivamogga |  | India | + |
| VSV | Shravasti |  | India | + |
| IXS | Silchar |  | India |  |
| IXB | Siliguri |  | India |  |
| SDW | Sindhudurg |  | India |  |
| SSE | Solapur |  | India | + |
| SXR | Srinagar |  | India |  |
| STV | Surat |  | India |  |
| TEZ | Tezpur |  | India |  |
| TEI | Tezu |  | India | + |
| TJV | Thanjavur |  | India | + |
| TRV | Thiruvananthapuram |  | India |  |
| TRZ | Tiruchirappalli |  | India |  |
| TIR | Tirupati |  | India |  |
| VDY | Toranagallu |  | India | + |
| TCR | Tuticorin |  | India | + |
| UDR | Udaipur |  | India |  |
| BDQ | Vadodara |  | India |  |
| VNS | Varanasi |  | India |  |
| GOI | Vasco da Gama |  | India |  |
| VGA | Vijayawada |  | India |  |
| VTZ | Visakhapatnam |  | India |  |
| WGC | Warangal |  | India | + |
| ZER | Ziro |  | India | + |
| EWE | Agats |  | Indonesia | + |
| IMU | Akimuga |  | Indonesia | + |
| ARD | Alor |  | Indonesia | + |
| AHI | Amahai |  | Indonesia | + |
| AMQ | Ambon |  | Indonesia | + |
| RUF | Amgotro |  | Indonesia | + |
| OJU | Ampana |  | Indonesia | + |
| AGD | Anggi |  | Indonesia | + |
| AAS | Apalapsili |  | Indonesia | + |
| ABU | Atambua |  | Indonesia | + |
| TXM | Atinjoe |  | Indonesia | + |
| AYW | Ayawasi |  | Indonesia | + |
| BXB | Babo |  | Indonesia | + |
| BXD | Bade |  | Indonesia | + |
| DPS | Bali |  | Indonesia |  |
| BPN | Balikpapan |  | Indonesia | + |
| BRG | Balirangen |  | Indonesia | + |
| NAF | Banaina |  | Indonesia | + |
| BTJ | Banda Aceh |  | Indonesia | + |
| NDA | Bandanaira |  | Indonesia | + |
| TKG | Bandar Lampung |  | Indonesia | + |
| BDO | Bandung |  | Indonesia | + |
| BDJ | Banjarbaru |  | Indonesia | + |
| BWX | Banyuwangi |  | Indonesia | + |
| BTH | Batam |  | Indonesia | + |
| BXM | Batom |  | Indonesia | + |
| BTW | Batu Licin |  | Indonesia | + |
| BUW | Bau Bau |  | Indonesia | + |
| BXW | Bawean |  | Indonesia | + |
| SEQ | Bengkalis |  | Indonesia | + |
| BKS | Bengkulu |  | Indonesia | + |
| BJK | Benjina |  | Indonesia | + |
| BIK | Biak |  | Indonesia | + |
| UGU | Bilogai |  | Indonesia | + |
| BMU | Bima |  | Indonesia | + |
| NTI | Bintuni |  | Indonesia | + |
| KJX | Blangpidie |  | Indonesia | + |
| CPF | Blora |  | Indonesia | + |
| BUI | Bokondini |  | Indonesia | + |
| APD | Bone |  | Indonesia | + |
| BXT | Bontang |  | Indonesia | + |
| PGQ | Buli |  | Indonesia | + |
| UOL | Buol |  | Indonesia | + |
| CJN | Cijulang |  | Indonesia | + |
| CXP | Cilacap |  | Indonesia | + |
| CBN | Cirebon |  | Indonesia | + |
| DRH | Dabra |  | Indonesia | + |
| DTD | Datadawai |  | Indonesia | + |
| DEX | Dekai |  | Indonesia | + |
| DOB | Dobo |  | Indonesia | + |
| DUM | Dumai |  | Indonesia | + |
| ELR | Elelim |  | Indonesia | + |
| EWI | Enarotali |  | Indonesia | + |
| ENE | Ende |  | Indonesia | + |
| ENG | Enggano |  | Indonesia | + |
| FKQ | Fakfak |  | Indonesia | + |
| GAV | Gag |  | Indonesia | + |
| GLX | Galela |  | Indonesia | + |
| GEB | Gebe |  | Indonesia | + |
| GTO | Gorontalo |  | Indonesia | + |
| GNS | Gunungsitoli |  | Indonesia | + |
| ILA | Ilaga |  | Indonesia | + |
| IUL | Ilu |  | Indonesia | + |
| INX | Inanwatan |  | Indonesia | + |
| CGK | Jakarta |  | Indonesia |  |
| HLP | Jakarta |  | Indonesia | + |
| PCB | Jakarta |  | Indonesia | + |
| DJB | Jambi |  | Indonesia | + |
| DJJ | Jayapura |  | Indonesia | + |
| JBB | Jember |  | Indonesia | + |
| AXO | Kabir |  | Indonesia | + |
| GYO | Kabupaten Gayo Lues |  | Indonesia | + |
| KNG | Kaimana |  | Indonesia | + |
| KBX | Kambuaya |  | Indonesia | + |
| KCD | Kamur |  | Indonesia | + |
| KAZ | Kao |  | Indonesia | + |
| KWB | Karimunjawa |  | Indonesia | + |
| KBF | Karubaga |  | Indonesia | + |
| KEQ | Kebar |  | Indonesia | + |
| DHX | Kediri |  | Indonesia | + |
| LLN | Kelila |  | Indonesia | + |
| KDI | Kendari |  | Indonesia | + |
| BQR | Kendek |  | Indonesia | + |
| KEI | Kepi |  | Indonesia | + |
| KJT | Kertajati |  | Indonesia | + |
| KTG | Ketapang |  | Indonesia | + |
| KMM | Kimaam |  | Indonesia | + |
| KOX | Kokonao |  | Indonesia | + |
| KXB | Kolaka |  | Indonesia | + |
| KOD | Kotabangun |  | Indonesia | + |
| KBU | Kotabaru |  | Indonesia | + |
| TFY | Krui |  | Indonesia | + |
| GXM | Kuala Kurun |  | Indonesia | + |
| MEQ | Kuala Pesisir |  | Indonesia | + |
| KOE | Kupang |  | Indonesia | + |
| LSR | Kutacane |  | Indonesia | + |
| LBJ | Labuan Bajo |  | Indonesia | + |
| LAH | Labuha |  | Indonesia | + |
| LUV | Langgur |  | Indonesia | + |
| LKA | Larantuka |  | Indonesia | + |
| LHI | Lereh |  | Indonesia | + |
| LMU | Letung |  | Indonesia | + |
| LWE | Lewoleba |  | Indonesia | + |
| LSX | Lhok Sukon |  | Indonesia | + |
| LSW | Lhokseumawe |  | Indonesia | + |
| LKM | Lolak |  | Indonesia | + |
| LOP | Lombok |  | Indonesia | + |
| LPU | Long Apung |  | Indonesia | + |
| LBW | Long Bawan |  | Indonesia | + |
| LKI | Lubang, Indonesia |  | Indonesia | + |
| LLJ | Lubuk Linggau |  | Indonesia | + |
| LYK | Lunyuk |  | Indonesia | + |
| LUW | Luwok |  | Indonesia | + |
| TTR | Makale |  | Indonesia | + |
| UPG | Makassar |  | Indonesia | + |
| MLG | Malang |  | Indonesia | + |
| LNU | Malinau |  | Indonesia | + |
| MJU | Mamuju |  | Indonesia | + |
| MDC | Manado |  | Indonesia | + |
| JHN | Mandailing |  | Indonesia | + |
| MAL | Mangole |  | Indonesia | + |
| MKW | Manokwari |  | Indonesia | + |
| RTU | Maratua |  | Indonesia | + |
| MSI | Masalembo |  | Indonesia | + |
| MXB | Masamba |  | Indonesia | + |
| MOF | Maumere |  | Indonesia | + |
| KNO | Medan |  | Indonesia | + |
| MES | Medan |  | Indonesia | + |
| GHS | Melak |  | Indonesia | + |
| MNA | Melonguane |  | Indonesia | + |
| AKQ | Menggala |  | Indonesia | + |
| MKQ | Merauke |  | Indonesia | + |
| RDE | Merdei |  | Indonesia | + |
| IAX | Miangas |  | Indonesia | + |
| MDP | Mindiptana |  | Indonesia | + |
| ONI | Moanamani |  | Indonesia | + |
| OTI | Morotai |  | Indonesia | + |
| MOH | Morowali |  | Indonesia | + |
| MWS | Morowali |  | Indonesia | + |
| BUU | Muara Bungo |  | Indonesia | + |
| HMS | Muara Teweh |  | Indonesia | + |
| MPC | Muko Muko |  | Indonesia | + |
| LII | Mulia |  | Indonesia | + |
| NBX | Nabire |  | Indonesia | + |
| NAM | Namniwel |  | Indonesia | + |
| NRE | Namrole |  | Indonesia | + |
| NPO | Nanga Pinoh |  | Indonesia | + |
| NTX | Natuna |  | Indonesia | + |
| FOO | Nomfor |  | Indonesia | + |
| NNX | Nunukan |  | Indonesia | + |
| IVD | Nusantara |  | Indonesia | + |
| OBD | Obano |  | Indonesia | + |
| OKQ | Okaba |  | Indonesia | + |
| OKL | Oksibil |  | Indonesia | + |
| PDG | Padang |  | Indonesia | + |
| AEG | Padang Sidempuan |  | Indonesia | + |
| PXA | Pagar Alam |  | Indonesia | + |
| PKY | Palangkaraya |  | Indonesia | + |
| PLM | Palembang |  | Indonesia | + |
| MWK | Palmatak |  | Indonesia | + |
| LLO | Palopo |  | Indonesia | + |
| PLW | Palu |  | Indonesia | + |
| PGK | Pangkal Pinang |  | Indonesia | + |
| PKN | Pangkalanbun |  | Indonesia | + |
| SIW | Parapat |  | Indonesia | + |
| PPR | Pasir Pengarayan |  | Indonesia | + |
| PKU | Pekanbaru |  | Indonesia | + |
| PDO | Pendopo |  | Indonesia | + |
| PNK | Pontianak |  | Indonesia | + |
| PSJ | Poso |  | Indonesia | + |
| PPJ | Pulau Panjang |  | Indonesia | + |
| PWL | Purwokerto |  | Indonesia | + |
| PSU | Putussibau |  | Indonesia | + |
| RAQ | Raha |  | Indonesia | + |
| RSK | Ransiki |  | Indonesia | + |
| RGT | Rengat |  | Indonesia | + |
| RTI | Rote |  | Indonesia | + |
| RTG | Ruteng |  | Indonesia | + |
| SBG | Sabang |  | Indonesia | + |
| SAU | Sabu |  | Indonesia | + |
| AAP | Samarinda |  | Indonesia | + |
| SMQ | Sampit |  | Indonesia | + |
| SQN | Sanana |  | Indonesia | + |
| SGQ | Sanggata |  | Indonesia | + |
| ZRM | Sarmi |  | Indonesia | + |
| SXK | Saumlaki |  | Indonesia | + |
| KSR | Selayar |  | Indonesia | + |
| SRG | Semarang |  | Indonesia | + |
| SEH | Senggeh |  | Indonesia | + |
| ZEG | Senggo |  | Indonesia | + |
| ZRI | Serui |  | Indonesia | + |
| KLP | Seruyan |  | Indonesia | + |
| FLZ | Sibolga |  | Indonesia | + |
| DTB | Silangit |  | Indonesia | + |
| NKD | Sinak |  | Indonesia | + |
| SKJ | Singkawang |  | Indonesia | + |
| SIQ | Singkep |  | Indonesia | + |
| FSH | Singkil |  | Indonesia | + |
| SQG | Sintang |  | Indonesia | + |
| RKI | Sipura Island |  | Indonesia | + |
| BJW | Soa |  | Indonesia | + |
| SQR | Soroako |  | Indonesia | + |
| SOQ | Sorong |  | Indonesia | + |
| SWQ | Sumbawa Besar |  | Indonesia | + |
| SUP | Sumenep |  | Indonesia | + |
| KRC | Sungai Penuh |  | Indonesia | + |
| SUB | Surabaya |  | Indonesia | + |
| SOC | Surakarta |  | Indonesia | + |
| TJG | Tabalong |  | Indonesia | + |
| NAH | Tahuna |  | Indonesia | + |
| TXE | Takengon |  | Indonesia | + |
| TAX | Taliabu |  | Indonesia | + |
| TBX | Tambelan |  | Indonesia | + |
| TMC | Tambolaka |  | Indonesia | + |
| TNB | Tanah Grogot |  | Indonesia | + |
| TMH | Tanah Merah |  | Indonesia | + |
| RTO | Tangerang |  | Indonesia | + |
| TJB | Tanjung Balai |  | Indonesia | + |
| TJQ | Tanjung Pandan |  | Indonesia | + |
| TNJ | Tanjung Pinang |  | Indonesia | + |
| BEJ | Tanjung Redeb |  | Indonesia | + |
| TJS | Tanjung Selor |  | Indonesia | + |
| TPK | Tapaktuan |  | Indonesia | + |
| TRK | Tarakan |  | Indonesia | + |
| TSY | Tasikmalaya |  | Indonesia | + |
| TTE | Ternate |  | Indonesia | + |
| JIO | Tiakur |  | Indonesia | + |
| WET | Tigi |  | Indonesia | + |
| TIM | Timika |  | Indonesia | + |
| TMY | Tiom |  | Indonesia | + |
| TLI | Tolitoli |  | Indonesia | + |
| TRT | Toraja |  | Indonesia | + |
| TBM | Tumbang Samba |  | Indonesia | + |
| TQQ | Waha |  | Indonesia | + |
| WBA | Wahai |  | Indonesia | + |
| WGP | Waingapu |  | Indonesia | + |
| RJM | Waisai |  | Indonesia | + |
| WMX | Wamena |  | Indonesia | + |
| WNI | Wangi-Wangi |  | Indonesia | + |
| WSR | Wasior |  | Indonesia | + |
| WDB | Weda |  | Indonesia | + |
| JOG | Yogyakarta |  | Indonesia | + |
| YIA | Yogyakarta |  | Indonesia | + |
| ABD | Abadan |  | Iran | + |
| AEU | Abu Musa |  | Iran | + |
| AWZ | Ahvaz |  | Iran | + |
| BSM | Amol |  | Iran | + |
| AJK | Araak |  | Iran | + |
| ADU | Ardabil |  | Iran | + |
| PGU | Asalouyeh |  | Iran | + |
| BXR | Bam |  | Iran | + |
| BND | Bandar Abbas |  | Iran | + |
| HDR | Bandar Abbas |  | Iran | + |
| BDH | Bandar Lengeh |  | Iran | + |
| XBJ | Birjand |  | Iran | + |
| BJB | Bojnord |  | Iran | + |
| BUZ | Bushehr |  | Iran | + |
| ZBR | Chabahar |  | Iran | + |
| DEF | Dezful |  | Iran | + |
| FAZ | Fasa |  | Iran | + |
| GCH | Gachsaran |  | Iran | + |
| GBT | Gorgan |  | Iran | + |
| HDM | Hamadan |  | Iran | + |
| NUJ | Hamadan |  | Iran | + |
| IFH | Hesa |  | Iran | + |
| IIL | Ilam |  | Iran | + |
| IAQ | Imam Hassan |  | Iran | + |
| IHR | Iranshahr |  | Iran | + |
| IFN | Isfahan | Ispahan | Iran | + |
| JAR | Jahrom |  | Iran | + |
| KNR | Jam |  | Iran | + |
| JSK | Jask |  | Iran | + |
| JYR | Jiroft |  | Iran | + |
| KLM | Kalaleh |  | Iran | + |
| PYK | Karaj |  | Iran | + |
| KKS | Kashan |  | Iran | + |
| KER | Kerman |  | Iran | + |
| KSH | Kermanshah |  | Iran | + |
| KHA | Khaneh |  | Iran | + |
| KHK | Khark |  | Iran | + |
| KHD | Khorramabad |  | Iran | + |
| KHY | Khoy |  | Iran | + |
| KIH | Kish |  | Iran | + |
| LFM | Lamerd |  | Iran | + |
| LRR | Lar |  | Iran | + |
| LVP | Lavan |  | Iran | + |
| MRX | Mahshahr |  | Iran | + |
| IMQ | Maku |  | Iran | + |
| ACP | Maragheh |  | Iran | + |
| MHD | Mashhad | Mechhed | Iran | + |
| QMJ | Masjed Soleyman |  | Iran | + |
| NSH | Nowshahr |  | Iran | + |
| AKW | Omidiyeh |  | Iran | + |
| OMI | Omidiyeh |  | Iran | + |
| PFQ | Parsabad |  | Iran | + |
| GZW | Qazvin |  | Iran | + |
| GSM | Qeshm |  | Iran | + |
| RJN | Rafsanjan |  | Iran | + |
| RZR | Ramsar |  | Iran | + |
| RAS | Rasht |  | Iran | + |
| AFZ | Sabzevar |  | Iran | + |
| SDG | Sanandaj |  | Iran | + |
| CKT | Sarakhs |  | Iran | + |
| SRY | Sari |  | Iran | + |
| SNX | Semnan |  | Iran | + |
| CQD | Shahrekord |  | Iran | + |
| RUD | Shahrud |  | Iran | + |
| SYZ | Shiraz | Chiraz | Iran | + |
| SXI | Siri |  | Iran | + |
| SYJ | Sirjan |  | Iran | + |
| TCX | Tabas |  | Iran | + |
| TBZ | Tabriz |  | Iran | + |
| IKA | Tehran | Téhéran | Iran | + |
| THR | Tehran | Téhéran | Iran | + |
| OMH | Urmia |  | Iran | + |
| YES | Yasuj |  | Iran | + |
| AZD | Yazd |  | Iran | + |
| ACZ | Zabol |  | Iran | + |
| ZAH | Zahedan |  | Iran | + |
| JWN | Zanjan |  | Iran | + |
| IQA | Al Asad |  | Iraq | + |
| TQD | Al Habbaniyah |  | Iraq | + |
| BGW | Baghdad | Bagdad | Iraq |  |
| BMN | Bamarni |  | Iraq | + |
| BSR | Basra | Bassorah | Iraq |  |
| EBL | Erbil |  | Iraq |  |
| KIK | Kirkuk | Kirkouk | Iraq | + |
| OSM | Mosul | Mossoul | Iraq | + |
| NJF | Najaf |  | Iraq | + |
| XNH | Nasiriyah |  | Iraq | + |
| RQW | Qayyarah |  | Iraq | + |
| ISU | Sulaymaniyah |  | Iraq | + |
| BYT | Bantry |  | Ireland | + |
| BLY | Belmullet |  | Ireland | + |
| NNR | Connemara |  | Ireland | + |
| ORK | Cork |  | Ireland |  |
| CFN | Donegal |  | Ireland |  |
| DUB | Dublin |  | Ireland |  |
| INQ | Inisheer |  | Ireland | + |
| IIA | Inishmaan |  | Ireland | + |
| IOR | Inishmore |  | Ireland | + |
| KIR | Kerry |  | Ireland |  |
| KKY | Kilkenny |  | Ireland | + |
| NOC | Knock |  | Ireland |  |
| SNN | Shannon |  | Ireland |  |
| SXL | Sligo |  | Ireland | + |
| WAT | Waterford |  | Ireland | + |
| IOM | Isle of Man | Île de Man | Isle of Man |  |
| BEV | Beersheba |  | Israel | + |
| VTM | Beersheba |  | Israel | + |
| ETM | Eilat |  | Israel |  |
| VDA | Eilat |  | Israel | + |
| HFA | Haifa |  | Israel |  |
| KSW | Kiryat Shmona |  | Israel | + |
| MTZ | Masada |  | Israel | + |
| MIP | Mitzpe Ramon |  | Israel | + |
| RPN | Rosh Pina |  | Israel | + |
| EIY | Sapir |  | Israel | + |
| TLV | Tel Aviv | Tel-Aviv | Israel |  |
| AHO | Alghero |  | Italy |  |
| AOT | Aosta |  | Italy | + |
| AVB | Aviano |  | Italy | + |
| BRI | Bari |  | Italy |  |
| BLX | Belluno |  | Italy | + |
| BGY | Bergamo | Bergame | Italy |  |
| BLQ | Bologna |  | Italy |  |
| BZO | Bolzano |  | Italy |  |
| BDS | Brindisi |  | Italy |  |
| CAG | Cagliari |  | Italy |  |
| EBA | Campo Nell'elba |  | Italy |  |
| CTA | Catania |  | Italy |  |
| CIY | Comiso |  | Italy |  |
| DCI | Decimomannu |  | Italy | + |
| AOI | Falconara Marittima |  | Italy |  |
| FLR | Firenze |  | Italy |  |
| FOG | Foggia |  | Italy |  |
| FRL | Forlì |  | Italy |  |
| LCC | Galatina |  | Italy | + |
| GOA | Genova |  | Italy |  |
| GRS | Grosseto |  | Italy | + |
| TAR | Grottaglie |  | Italy | + |
| CRV | Isola di Capo Rizzuto |  | Italy |  |
| SUF | Lamezia Terme |  | Italy |  |
| LMP | Lampedusa |  | Italy |  |
| CUF | Levaldigi |  | Italy |  |
| LIN | Milan · Linate |  | Italy |  |
| MXP | Milan · Malpensa |  | Italy |  |
| VBS | Montichiari |  | Italy |  |
| NAP | Napoli |  | Italy |  |
| OLB | Olbia |  | Italy |  |
| FNU | Oristano |  | Italy | + |
| PMO | Palermo |  | Italy |  |
| PNL | Pantelleria |  | Italy |  |
| PMF | Parma |  | Italy |  |
| PEG | Perugia |  | Italy |  |
| PSR | Pescara |  | Italy |  |
| PSA | Pisa |  | Italy |  |
| RAN | Ravenna |  | Italy | + |
| REG | Reggio Calabria |  | Italy |  |
| RMI | Rimini |  | Italy |  |
| CIA | Rome · Ciampino |  | Italy |  |
| FCO | Rome · Fiumicino |  | Italy |  |
| QSR | Salerno |  | Italy |  |
| TPS | Trapani |  | Italy |  |
| TQR | Tremiti Islands |  | Italy | + |
| TSF | Treviso |  | Italy |  |
| TRS | Trieste |  | Italy |  |
| TRN | Turin |  | Italy |  |
| VCE | Venice | Venise | Italy |  |
| VRN | Verona | Vérone | Italy |  |
| OCJ | Boscobel |  | Jamaica |  |
| KIN | Kingston |  | Jamaica |  |
| MBJ | Montego Bay |  | Jamaica |  |
| NEG | Negril |  | Jamaica | + |
| POT | Port Antonio |  | Jamaica | + |
| KTP | Tinson Pen |  | Jamaica |  |
| AGJ | Aguni |  | Japan | + |
| AXT | Akita |  | Japan |  |
| AXJ | Amakusa |  | Japan |  |
| ASJ | Amami |  | Japan |  |
| AOJ | Aomori |  | Japan |  |
| AKJ | Asahikawa |  | Japan |  |
| NJA | Atsugi |  | Japan | + |
| FKJ | Fukui |  | Japan | + |
| FUK | Fukuoka |  | Japan |  |
| OKO | Fussa |  | Japan | + |
| QGU | Gifu |  | Japan | + |
| FUJ | Goto |  | Japan |  |
| HAC | Hachijojima |  | Japan |  |
| HHE | Hachinohe |  | Japan | + |
| HKD | Hakodate |  | Japan |  |
| HNA | Hanamaki |  | Japan |  |
| HIJ | Hiroshima |  | Japan |  |
| HIW | Hiroshima |  | Japan | + |
| IEJ | Ie |  | Japan | + |
| IKI | Iki |  | Japan |  |
| ISG | Ishigaki |  | Japan |  |
| IWK | Iwakuni |  | Japan |  |
| IWO | Iwo Jima |  | Japan | + |
| OIM | Izu Oshima |  | Japan |  |
| IZO | Izumo |  | Japan |  |
| DNA | Kadena |  | Japan | + |
| KOJ | Kagoshima |  | Japan |  |
| KMQ | Kanazawa |  | Japan |  |
| KKX | Kikai |  | Japan |  |
| ONJ | Kitaakita |  | Japan |  |
| KTD | Kitadaitōjima |  | Japan |  |
| KKJ | Kitakyushu |  | Japan |  |
| UKB | Kobe |  | Japan |  |
| KMJ | Kumamoto |  | Japan |  |
| UEO | Kumejima |  | Japan |  |
| KUH | Kushiro |  | Japan |  |
| IWJ | Masuda |  | Japan |  |
| MMJ | Matsumoto |  | Japan |  |
| MYJ | Matsuyama |  | Japan |  |
| MMD | Minamidaito |  | Japan |  |
| MSJ | Misawa |  | Japan |  |
| MYE | Miyakejima |  | Japan |  |
| MMY | Miyakojima |  | Japan |  |
| SHI | Miyakojima |  | Japan |  |
| KMI | Miyazaki |  | Japan |  |
| MBE | Monbetsu |  | Japan |  |
| NGS | Nagasaki |  | Japan |  |
| OMJ | Nagasaki |  | Japan | + |
| NGO | Nagoya |  | Japan |  |
| NKM | Nagoya |  | Japan |  |
| OKA | Naha |  | Japan |  |
| SHB | Nakashibetsu |  | Japan |  |
| KCZ | Nankoku |  | Japan |  |
| KIJ | Niigata |  | Japan |  |
| OBO | Obihiro |  | Japan |  |
| MUS | Ogasawara |  | Japan | + |
| OIT | Oita |  | Japan |  |
| OKJ | Okayama |  | Japan |  |
| OKE | Okinoerabu |  | Japan |  |
| OKI | Okinoshima |  | Japan |  |
| OIR | Okushiri Island |  | Japan |  |
| IBR | Omitama |  | Japan |  |
| ITM | Osaka · Itami |  | Japan |  |
| KIX | Osaka · Kansai |  | Japan |  |
| MMB | Ōzora |  | Japan |  |
| RBJ | Rebun |  | Japan | + |
| RIS | Rishiri |  | Japan |  |
| SDS | Sado |  | Japan |  |
| HSG | Saga |  | Japan |  |
| CTS | Sapporo |  | Japan |  |
| OKD | Sapporo |  | Japan |  |
| SDJ | Sendai |  | Japan |  |
| SHM | Shirahama |  | Japan |  |
| FSZ | Shizuoka |  | Japan |  |
| SYO | Shonai |  | Japan |  |
| FKS | Sukagawa |  | Japan |  |
| TAK | Takamatsu |  | Japan |  |
| HTR | Taketomi |  | Japan | + |
| TNE | Tanegashima |  | Japan |  |
| TRA | Tarama |  | Japan |  |
| TKN | Tokunoshima |  | Japan |  |
| TKS | Tokushima |  | Japan |  |
| HND | Tokyo · Haneda |  | Japan |  |
| NRT | Tokyo · Narita |  | Japan |  |
| TTJ | Tottori |  | Japan |  |
| TOY | Toyama |  | Japan |  |
| TJH | Toyooka |  | Japan |  |
| TSJ | Tsushima |  | Japan |  |
| UBJ | Ube |  | Japan |  |
| NTQ | Wajima |  | Japan |  |
| WKJ | Wakkanai |  | Japan |  |
| KUM | Yakushima |  | Japan |  |
| GAJ | Yamagata |  | Japan |  |
| YGJ | Yonago |  | Japan |  |
| OGN | Yonaguni |  | Japan |  |
| RNJ | Yoron |  | Japan |  |
| KJP | Zamami |  | Japan | + |
| JER | Jersey |  | Jersey |  |
| ADJ | Amman |  | Jordan | + |
| AMM | Amman |  | Jordan |  |
| AQJ | Aqaba |  | Jordan | + |
| OMF | Mafraq |  | Jordan | + |
| SCO | Aktau | Aktaou | Kazakhstan | + |
| AKX | Aktobe | Aktioubé | Kazakhstan | + |
| ALA | Almaty |  | Kazakhstan |  |
| BXJ | Almaty |  | Kazakhstan | + |
| AYK | Arkalyk |  | Kazakhstan | + |
| NQZ | Astana |  | Kazakhstan | + |
| ATX | Atbasar |  | Kazakhstan | + |
| GUW | Atyrau | Atyraou | Kazakhstan | + |
| BXY | Baikonur | Baïkonour | Kazakhstan | + |
| BXH | Balkhash |  | Kazakhstan | + |
| EKB | Ekibastuz |  | Kazakhstan | + |
| KGF | Karaganda |  | Kazakhstan | + |
| KOV | Kokshetau |  | Kazakhstan | + |
| KSN | Kostanay | Kostanaï | Kazakhstan | + |
| KZO | Kyzylorda |  | Kazakhstan | + |
| PWQ | Pavlodar |  | Kazakhstan | + |
| PPK | Petropavl |  | Kazakhstan | + |
| PLX | Semey | Semeï | Kazakhstan | + |
| CIT | Shymkent | Chymkent | Kazakhstan | + |
| TDK | Taldykorgan |  | Kazakhstan | + |
| DMB | Taraz |  | Kazakhstan | + |
| HSA | Turkistan | Turkestan | Kazakhstan | + |
| URA | Uralsk |  | Kazakhstan | + |
| UZR | Urzhar |  | Kazakhstan | + |
| USJ | Usharal |  | Kazakhstan | + |
| UKK | Ust-Kamenogorsk | Oust-Kamenogorsk | Kazakhstan | + |
| SZI | Zaysan |  | Kazakhstan | + |
| HRC | Zhayrem |  | Kazakhstan | + |
| DZN | Zhezkazgan | Jezkazgan | Kazakhstan | + |
| LBN | Akorian |  | Kenya | + |
| ASV | Amboseli |  | Kenya | + |
| ANA | Angama Mara |  | Kenya | + |
| BMQ | Bamburi |  | Kenya | + |
| EDL | Eldoret |  | Kenya | + |
| EYS | Eliye Springs |  | Kenya | + |
| GAS | Garissa |  | Kenya | + |
| HOA | Hola |  | Kenya | + |
| UAS | Isiolo West |  | Kenya | + |
| GGM | Kakamega |  | Kenya | + |
| KLK | Kalokol |  | Kenya | + |
| KEU | Keekorok |  | Kenya | + |
| KEY | Kericho |  | Kenya | + |
| KTJ | Kichwa Tembo |  | Kenya | + |
| VPG | Kikambala |  | Kenya | + |
| ILU | Kilaguni |  | Kenya | + |
| KRV | Kimwarer |  | Kenya | + |
| KIS | Kisumu |  | Kenya | + |
| KTL | Kitale |  | Kenya | + |
| KIU | Kiunga, Kenya |  | Kenya | + |
| KWY | Kiwayu |  | Kenya | + |
| LAU | Lamu |  | Kenya | + |
| LBK | Liboi |  | Kenya | + |
| LOK | Lodwar |  | Kenya | + |
| LOY | Loiyangalani |  | Kenya | + |
| LKG | Lokichogio |  | Kenya | + |
| MYD | Malindi |  | Kenya | + |
| NDE | Mandera |  | Kenya | + |
| HKR | Mara North |  | Kenya | + |
| MDR | Mara Rianta |  | Kenya | + |
| MRE | Mara Serena |  | Kenya | + |
| OSJ | Mara Simba |  | Kenya | + |
| RBT | Marsabit |  | Kenya | + |
| JJM | Meru |  | Kenya | + |
| MBA | Mombasa |  | Kenya |  |
| OYL | Moyale, Kenya |  | Kenya | + |
| NBO | Nairobi |  | Kenya |  |
| WIL | Nairobi |  | Kenya | + |
| NUU | Nakuru |  | Kenya | + |
| NYK | Nanyuki |  | Kenya | + |
| NYE | Nyeri |  | Kenya | + |
| OLG | Olare Orok |  | Kenya | + |
| OLX | Olkiombo |  | Kenya | + |
| UKA | Ukunda |  | Kenya | + |
| WJR | Wajir |  | Kenya | + |
| ABF | Abaiang |  | Kiribati | + |
| AEA | Abemama |  | Kiribati | + |
| AAK | Aranuka |  | Kiribati | + |
| AIS | Arorae |  | Kiribati | + |
| BEZ | Beru |  | Kiribati | + |
| BBG | Butaritari |  | Kiribati | + |
| CIS | Kanton |  | Kiribati | + |
| CXI | Kiritimati |  | Kiribati | + |
| KUC | Kuria |  | Kiribati | + |
| MNK | Maiana |  | Kiribati | + |
| MTK | Makin |  | Kiribati | + |
| MZK | Marakei |  | Kiribati | + |
| NIG | Nikunau |  | Kiribati | + |
| NON | Nonouti |  | Kiribati | + |
| OOT | Onotoa |  | Kiribati | + |
| TBF | Tabiteuea North |  | Kiribati | + |
| TSU | Tabiteuea South |  | Kiribati | + |
| TNV | Tabuaeran |  | Kiribati | + |
| TMN | Tamana |  | Kiribati | + |
| TRW | Tarawa |  | Kiribati | + |
| TNQ | Teraina |  | Kiribati | + |
| PRN | Pristina |  | Kosovo |  |
| XIJ | Ahmed Al Jaber |  | Kuwait | + |
| KWI | Kuwait City | Koweït | Kuwait |  |
| BSZ | Bishkek | Bichkek | Kyrgyzstan | + |
| IKU | Issyk-Kul |  | Kyrgyzstan | + |
| IKG | Karakol |  | Kyrgyzstan | + |
| OSS | Osh | Och | Kyrgyzstan | + |
| AOU | Attopeu |  | Laos | + |
| BOR | Bokeo |  | Laos | + |
| HOE | Huay Xai |  | Laos | + |
| LXG | Luang Namtha |  | Laos | + |
| LPQ | Luang Phabang | Luang Prabang | Laos | + |
| ODY | Oudomsay |  | Laos | + |
| PKZ | Pakse |  | Laos | + |
| PCQ | Phongsaly |  | Laos | + |
| ZBY | Sainyabuli |  | Laos | + |
| VNA | Salavan |  | Laos | + |
| NEU | Sam Neua |  | Laos | + |
| ZVK | Savannakhet |  | Laos | + |
| THK | Thakhek |  | Laos | + |
| VTE | Vientiane |  | Laos | + |
| XKH | Xieng Khouang |  | Laos | + |
| XIE | Xienglom |  | Laos | + |
| LPX | Liepāja |  | Latvia | + |
| RIX | Riga |  | Latvia |  |
| VNT | Ventspils |  | Latvia | + |
| BEY | Beirut | Beyrouth | Lebanon |  |
| KYE | Tripoli, Lebanon |  | Lebanon | + |
| LEF | Lebakeng |  | Lesotho | + |
| LRB | Leribe |  | Lesotho | + |
| LES | Lesobeng |  | Lesotho | + |
| MFC | Mafeteng |  | Lesotho | + |
| MSU | Maseru |  | Lesotho | + |
| MSG | Matsaile |  | Lesotho | + |
| MKH | Mokhotlong |  | Lesotho | + |
| NKU | Nkaus |  | Lesotho | + |
| PEL | Pelaneng |  | Lesotho | + |
| UNE | Qacha's Nek |  | Lesotho | + |
| UTG | Quthing |  | Lesotho | + |
| SHK | Sehonghong |  | Lesotho | + |
| SKQ | Sekakes |  | Lesotho | + |
| SOK | Semonkong |  | Lesotho | + |
| SHZ | Seshutes |  | Lesotho | + |
| THB | Thaba-Tseka |  | Lesotho | + |
| TKO | Tlokoeng |  | Lesotho | + |
| BYL | Beliyela |  | Liberia | + |
| UCN | Buchanan |  | Liberia | + |
| FOY | Foya |  | Liberia | + |
| GRC | Grand Cess |  | Liberia | + |
| SNI | Greenville, Liberia |  | Liberia | + |
| CPA | Harper |  | Liberia | + |
| MLW | Monrovia |  | Liberia | + |
| ROB | Monrovia |  | Liberia | + |
| NIA | Nimba |  | Liberia | + |
| RVC | River Cess |  | Liberia | + |
| SAZ | Sasstown |  | Liberia | + |
| TPT | Tapeta |  | Liberia | + |
| VOI | Voinjama |  | Liberia | + |
| THC | Zwedru |  | Liberia | + |
| LAQ | Al Bayda |  | Libya | + |
| BEN | Benghazi |  | Libya | + |
| BCQ | Brak |  | Libya | + |
| LTD | Ghadames |  | Libya | + |
| GHT | Ghat |  | Libya | + |
| HUQ | Hon |  | Libya | + |
| AKF | Kufra |  | Libya | + |
| LMQ | Marsa Al Brega |  | Libya | + |
| DNF | Martuba |  | Libya | + |
| MRA | Misrata |  | Libya | + |
| NFR | Nafurah |  | Libya | + |
| SEB | Sabha |  | Libya | + |
| SRX | Sirt | Syrte | Libya | + |
| TOB | Tobruk |  | Libya | + |
| MJI | Tripoli |  | Libya | + |
| QUB | Ubari |  | Libya | + |
| ZIS | Zintan |  | Libya | + |
| WAX | Zuwarah |  | Libya | + |
| KUN | Kaunas |  | Lithuania |  |
| PLQ | Palanga |  | Lithuania | + |
| PNV | Panevėžys |  | Lithuania | + |
| SQQ | Šiauliai |  | Lithuania | + |
| VNO | Vilnius |  | Lithuania |  |
| LUX | Luxembourg |  | Luxembourg |  |
| MFM | Macau | Macao | Macau | + |
| XZM | Macau | Macao | Macau | + |
| AHY | Ambatolahy |  | Madagascar | + |
| AMY | Ambatomainty |  | Madagascar | + |
| WAM | Ambatondrazaka |  | Madagascar | + |
| AMB | Ambilobe |  | Madagascar | + |
| IVA | Ampampamena |  | Madagascar | + |
| AMP | Ampanihy |  | Madagascar | + |
| HVA | Analalava |  | Madagascar | + |
| ZWA | Andapa |  | Madagascar | + |
| DVD | Andavadoaka |  | Madagascar | + |
| WAD | Andriamena |  | Madagascar | + |
| JVA | Ankavandra |  | Madagascar | + |
| WAK | Ankazoabo |  | Madagascar | + |
| TZO | Ankisatra |  | Madagascar | + |
| NKO | Ankokoambo |  | Madagascar | + |
| TNR | Antananarivo |  | Madagascar |  |
| WAQ | Antsalova |  | Madagascar | + |
| ANM | Antsirabe |  | Madagascar | + |
| ATJ | Antsirabe, Madagascar |  | Madagascar | + |
| DIE | Antsiranana |  | Madagascar | + |
| WAI | Antsohihy |  | Madagascar | + |
| WBE | Bealanana |  | Madagascar | + |
| WBD | Befandriana |  | Madagascar | + |
| OVA | Bekily |  | Madagascar | + |
| BMD | Belo Sur Tsiribihina |  | Madagascar | + |
| BZM | Bemolanga |  | Madagascar | + |
| WBO | Beroroha |  | Madagascar | + |
| BSV | Besakoa |  | Madagascar | + |
| BPY | Besalampy |  | Madagascar | + |
| BKU | Betioky |  | Madagascar | + |
| DOA | Doany |  | Madagascar | + |
| RVA | Farafangana |  | Madagascar | + |
| WFI | Fianarantsoa |  | Madagascar | + |
| IHO | Ihosy |  | Madagascar | + |
| ILK | Ilaka |  | Madagascar | + |
| RLR | Isalo |  | Madagascar | + |
| MJN | Mahajanga |  | Madagascar | + |
| VVB | Mahanoro |  | Madagascar | + |
| MXT | Maintirano |  | Madagascar | + |
| WML | Malaimbandy |  | Madagascar | + |
| WMP | Mampikony |  | Madagascar | + |
| WVK | Manakara |  | Madagascar | + |
| WMR | Mananara Nord |  | Madagascar | + |
| MNJ | Mananjary |  | Madagascar | + |
| WMD | Mandabe |  | Madagascar | + |
| WMA | Mandritsara |  | Madagascar | + |
| MJA | Manja |  | Madagascar | + |
| WMN | Maroantsetra |  | Madagascar | + |
| ZVA | Miandrivazo |  | Madagascar | + |
| TVA | Morafenobe |  | Madagascar | + |
| OHB | Moramanga |  | Madagascar | + |
| MXM | Morombe |  | Madagascar | + |
| MOQ | Morondava |  | Madagascar | + |
| NOS | Nosy Be |  | Madagascar | + |
| WPB | Port Bergé |  | Madagascar | + |
| SMS | Sainte-Marie |  | Madagascar | + |
| SVB | Sambava |  | Madagascar | + |
| DWB | Soalala |  | Madagascar | + |
| WTA | Tambohorano |  | Madagascar | + |
| TDV | Tanandava |  | Madagascar | + |
| TMM | Toamasina |  | Madagascar | + |
| FTU | Tôlanaro |  | Madagascar | + |
| TLE | Toliara |  | Madagascar | + |
| TTS | Tsaratanana |  | Madagascar | + |
| WTS | Tsiroanomandidy |  | Madagascar | + |
| VND | Vangaindrano |  | Madagascar | + |
| VAT | Vatomandry |  | Madagascar | + |
| VOH | Vohemar |  | Madagascar | + |
| BLZ | Blantyre |  | Malawi | + |
| CEH | Chelinda |  | Malawi | + |
| CMK | Club Makokola |  | Malawi | + |
| DWA | Dwangwa |  | Malawi | + |
| KGJ | Karonga |  | Malawi | + |
| KBQ | Kasungu |  | Malawi | + |
| LIX | Likoma |  | Malawi | + |
| LLW | Lilongwe |  | Malawi | + |
| VUU | Liwonde |  | Malawi | + |
| MYZ | Monkey Bay |  | Malawi | + |
| ZZU | Mzuzu |  | Malawi | + |
| LMB | Salima |  | Malawi | + |
| AOR | Alor Satar |  | Malaysia | + |
| BKM | Bakalalan |  | Malaysia | + |
| BBN | Bario |  | Malaysia | + |
| BLG | Belaga |  | Malaysia | + |
| BTU | Bintulu |  | Malaysia | + |
| BWH | Butterworth |  | Malaysia | + |
| IPH | Ipoh |  | Malaysia | + |
| JHB | Johor Bahru |  | Malaysia | + |
| KPI | Kapit |  | Malaysia | + |
| KGU | Keningau |  | Malaysia | + |
| KTE | Kerteh |  | Malaysia | + |
| KBR | Kota Baharu |  | Malaysia | + |
| BKI | Kota Kinabalu |  | Malaysia | + |
| KUL | Kuala Lumpur |  | Malaysia |  |
| SZB | Kuala Lumpur |  | Malaysia | + |
| TGG | Kuala Terengganu |  | Malaysia | + |
| KUA | Kuantan |  | Malaysia | + |
| KCH | Kuching |  | Malaysia | + |
| KUD | Kudat |  | Malaysia | + |
| LBU | Labuan |  | Malaysia | + |
| LDU | Lahad Datu |  | Malaysia | + |
| LGK | Langkawi |  | Malaysia | + |
| LWY | Lawas |  | Malaysia | + |
| LAC | Layang-Layang |  | Malaysia | + |
| LMN | Limbang |  | Malaysia | + |
| LKH | Long Akah |  | Malaysia | + |
| LBP | Long Banga |  | Malaysia | + |
| LGL | Long Lellang |  | Malaysia | + |
| GSA | Long Miau |  | Malaysia | + |
| LSM | Long Semado |  | Malaysia | + |
| ODN | Long Seridan |  | Malaysia | + |
| LSU | Long Sukang |  | Malaysia | + |
| MKZ | Malacca |  | Malaysia | + |
| MUR | Marudi |  | Malaysia | + |
| MEP | Mersing |  | Malaysia | + |
| MYY | Miri |  | Malaysia | + |
| MKM | Mukah |  | Malaysia | + |
| MZV | Mulu |  | Malaysia | + |
| PAY | Pamol |  | Malaysia | + |
| PKG | Pangkor |  | Malaysia | + |
| PEN | Penang |  | Malaysia | + |
| RNU | Ranau |  | Malaysia | + |
| RDN | Redang |  | Malaysia | + |
| SXS | Sahabat |  | Malaysia | + |
| SDK | Sandakan |  | Malaysia | + |
| BSE | Sematan |  | Malaysia | + |
| SMM | Semporna |  | Malaysia | + |
| SPE | Sepulot |  | Malaysia | + |
| SBW | Sibu |  | Malaysia | + |
| SPT | Sipitang |  | Malaysia | + |
| SWY | Sitiawan |  | Malaysia | + |
| GTK | Sungai Tekai |  | Malaysia | + |
| TPG | Taiping |  | Malaysia | + |
| SXT | Taman Negara |  | Malaysia | + |
| TGC | Tanjung Manis |  | Malaysia | + |
| TWU | Tawau |  | Malaysia | + |
| TEL | Telupid |  | Malaysia | + |
| TOD | Tioman |  | Malaysia | + |
| TMG | Tomanggong |  | Malaysia | + |
| DRV | Baa Atoll |  | Maldives | + |
| FMT | Faresmaathodaa |  | Maldives | + |
| FND | Funadhoo |  | Maldives | + |
| FVM | Fuvahmulah |  | Maldives | + |
| GAN | Gan |  | Maldives | + |
| HAQ | Haa Dhaalu Atoll |  | Maldives | + |
| HRF | Hoarafushi |  | Maldives | + |
| GKK | Huvadhu Atoll |  | Maldives | + |
| KDM | Huvadhu Atoll |  | Maldives | + |
| IFU | Ifuru |  | Maldives | + |
| KDO | Kadhdhoo |  | Maldives | + |
| DDD | Kudahuvadhoo |  | Maldives | + |
| HDK | Kulhudhuffushi |  | Maldives | + |
| VAM | Maamigili |  | Maldives | + |
| RUL | Maavaarulu |  | Maldives | + |
| MLE | Malé |  | Maldives |  |
| MUM | Muli |  | Maldives | + |
| LMV | Naifaru |  | Maldives | + |
| NMF | Noonu Atoll |  | Maldives | + |
| TMF | Thimarafushi |  | Maldives | + |
| BKO | Bamako |  | Mali | + |
| GAQ | Gao |  | Mali | + |
| GUD | Goundam |  | Mali | + |
| KYS | Kayes |  | Mali | + |
| NRM | Keibane |  | Mali | + |
| KNZ | Kenieba |  | Mali | + |
| MZI | Mopti |  | Mali | + |
| NIX | Nioro du Sahel |  | Mali | + |
| KSS | Sikasso |  | Mali | + |
| TOM | Timbuktu | Tombouctou | Mali | + |
| EYL | Yélimané |  | Mali | + |
| JCO | Comino |  | Malta | + |
| GZM | Gozo |  | Malta | + |
| MLA | Malta | Malte | Malta |  |
| JEJ | Ailinglapalap Atoll |  | Marshall Islands | + |
| AIC | Ailinglaplap |  | Marshall Islands | + |
| JAT | Ailinglaplap |  | Marshall Islands | + |
| AIM | Ailuk |  | Marshall Islands | + |
| TIC | Arno |  | Marshall Islands | + |
| AUL | Aur |  | Marshall Islands | + |
| BII | Bikini |  | Marshall Islands | + |
| EBN | Ebadon |  | Marshall Islands | + |
| EBO | Ebon |  | Marshall Islands | + |
| EJT | Enejit |  | Marshall Islands | + |
| ENT | Enewetak |  | Marshall Islands | + |
| UIT | Jaluit |  | Marshall Islands | + |
| KBT | Kaben |  | Marshall Islands | + |
| KIO | Kili |  | Marshall Islands | + |
| KWA | Kwajalein |  | Marshall Islands | + |
| LML | Lae, Marshall Islands |  | Marshall Islands | + |
| LIK | Likiep |  | Marshall Islands | + |
| MJE | Majkin |  | Marshall Islands | + |
| MAJ | Majuro |  | Marshall Islands | + |
| MAV | Maloelap |  | Marshall Islands | + |
| EAL | Mejato |  | Marshall Islands | + |
| MJB | Mejit |  | Marshall Islands | + |
| MIJ | Mili Island |  | Marshall Islands | + |
| NDK | Namorik |  | Marshall Islands | + |
| RNP | Rongelap Island |  | Marshall Islands | + |
| TBV | Tabal |  | Marshall Islands | + |
| UJE | Ujae |  | Marshall Islands | + |
| UTK | Utirik |  | Marshall Islands | + |
| WJA | Woja |  | Marshall Islands | + |
| WTO | Wotho Island |  | Marshall Islands | + |
| WTE | Wotje |  | Marshall Islands | + |
| FDF | Fort de France | Fort-de-France | Martinique |  |
| AEO | Aioun El Atrouss |  | Mauritania | + |
| AJJ | Akjoujt |  | Mauritania | + |
| ATR | Atar |  | Mauritania | + |
| BGH | Boghe |  | Mauritania | + |
| OTL | Boutilimit |  | Mauritania | + |
| FGD | Fderik |  | Mauritania | + |
| KED | Kaédi |  | Mauritania | + |
| KFA | Kiffa |  | Mauritania | + |
| MOM | Moudjeria |  | Mauritania | + |
| EMN | Néma |  | Mauritania | + |
| NDB | Nouadhibou |  | Mauritania | + |
| NKC | Nouakchott |  | Mauritania | + |
| SEY | Sélibaby |  | Mauritania | + |
| THT | Tamchakett |  | Mauritania | + |
| THI | Tichitt |  | Mauritania | + |
| TIY | Tidjikja |  | Mauritania | + |
| TMD | Timbedra |  | Mauritania | + |
| OUZ | Zouérate |  | Mauritania | + |
| MRU | Mauritius | Maurice | Mauritius |  |
| RRG | Rodrigues |  | Mauritius | + |
| AHG | Vingt Cinq |  | Mauritius | + |
| DZA | Mayotte |  | Mayotte | + |
| ACA | Acapulco |  | Mexico |  |
| AGU | Aguascalientes |  | Mexico |  |
| XAL | Álamos |  | Mexico | + |
| AZG | Apatzingán |  | Mexico | + |
| AZP | Atizapán de Zaragoza |  | Mexico | + |
| BHL | Bahía de los Ángeles |  | Mexico | + |
| CSW | Cabo San Lucas |  | Mexico |  |
| CPE | Campeche |  | Mexico |  |
| CNA | Cananea |  | Mexico | + |
| CUN | Cancun | Cancún | Mexico |  |
| CYW | Celaya |  | Mexico | + |
| CTM | Chetumal |  | Mexico |  |
| CUU | Chihuahua |  | Mexico |  |
| ACN | Ciudad Acuña |  | Mexico | + |
| CUA | Ciudad Constitución |  | Mexico | + |
| CME | Ciudad del Carmen |  | Mexico |  |
| CJS | Ciudad Juárez |  | Mexico |  |
| TAM | Ciudad Madero |  | Mexico |  |
| MMC | Ciudad Mante |  | Mexico | + |
| CEN | Ciudad Obregón |  | Mexico |  |
| CVM | Ciudad Victoria |  | Mexico |  |
| CLQ | Colima |  | Mexico |  |
| CJT | Comitán |  | Mexico | + |
| CZM | Cozumel |  | Mexico |  |
| CVJ | Cuernavaca |  | Mexico | + |
| CUL | Culiacán |  | Mexico |  |
| DGO | Durango |  | Mexico |  |
| ESE | Ensenada |  | Mexico | + |
| GDL | Guadalajara |  | Mexico |  |
| GYM | Guaymas |  | Mexico |  |
| GUB | Guerrero Negro |  | Mexico | + |
| HMO | Hermosillo |  | Mexico |  |
| HUX | Huatulco |  | Mexico |  |
| ISJ | Isla Mujeres |  | Mexico | + |
| ZIH | Ixtapa |  | Mexico |  |
| IZT | Ixtepec |  | Mexico |  |
| LAP | La Paz |  | Mexico |  |
| PCO | La Ribera |  | Mexico | + |
| LOM | Lagos de Moreno |  | Mexico | + |
| LZC | Lázaro Cárdenas |  | Mexico | + |
| LTO | Loreto |  | Mexico |  |
| SJD | Los Cabos |  | Mexico |  |
| LMM | Los Mochis |  | Mexico |  |
| ZLO | Manzanillo |  | Mexico |  |
| MAM | Matamoros |  | Mexico |  |
| MZT | Mazatlan |  | Mexico |  |
| MID | Merida |  | Mexico |  |
| MXL | Mexicali |  | Mexico |  |
| MEX | Mexico City | Mexico | Mexico |  |
| NLU | Mexico City |  | Mexico |  |
| MTT | Minatitlán |  | Mexico |  |
| LOV | Monclova |  | Mexico | + |
| MTY | Monterrey |  | Mexico |  |
| NTR | Monterrey |  | Mexico | + |
| MLM | Morelia |  | Mexico |  |
| MUG | Mulegé |  | Mexico | + |
| SRL | Mulegé |  | Mexico | + |
| NOG | Nogales, Mexico |  | Mexico | + |
| NCG | Nuevo Casas Grandes |  | Mexico | + |
| NLD | Nuevo Laredo |  | Mexico |  |
| OAX | Oaxaca |  | Mexico |  |
| PQM | Palenque |  | Mexico | + |
| PDS | Piedras Negras |  | Mexico |  |
| PCM | Playa del Carmen |  | Mexico | + |
| PAZ | Poza Rica |  | Mexico |  |
| PBC | Puebla |  | Mexico |  |
| PXM | Puerto Escondido |  | Mexico |  |
| PPE | Puerto Peñasco |  | Mexico | + |
| PVR | Puerto Vallarta |  | Mexico |  |
| AJS | Punta Abreojos |  | Mexico | + |
| PCV | Punta Chivato |  | Mexico | + |
| QRO | Querétaro |  | Mexico |  |
| REX | Reynosa |  | Mexico |  |
| SCX | Salina Cruz |  | Mexico | + |
| SLW | Saltillo |  | Mexico |  |
| SFH | San Felipe, Mexico |  | Mexico | + |
| SGM | San Ignacio |  | Mexico | + |
| SLP | San Luis Potosí |  | Mexico |  |
| UAC | San Luis Río Colorado |  | Mexico | + |
| SNQ | San Quintín |  | Mexico | + |
| BJX | Silao |  | Mexico |  |
| TSL | Tamuín |  | Mexico | + |
| TAP | Tapachula |  | Mexico |  |
| TCN | Tehuacán |  | Mexico | + |
| TPQ | Tepic |  | Mexico |  |
| TIJ | Tijuana |  | Mexico |  |
| CZA | Tinúm |  | Mexico | + |
| TZM | Tizimin |  | Mexico | + |
| TLC | Toluca |  | Mexico |  |
| TRC | Torreón |  | Mexico |  |
| TQO | Tulum |  | Mexico |  |
| TUY | Tulum |  | Mexico | + |
| TGZ | Tuxtla Gutiérrez |  | Mexico |  |
| UPN | Uruapan |  | Mexico |  |
| VER | Veracruz |  | Mexico |  |
| VSA | Villahermosa |  | Mexico |  |
| JAL | Xalapa |  | Mexico | + |
| ZCL | Zacatecas |  | Mexico |  |
| ZMM | Zamora |  | Mexico | + |
| TKK | Chuuk |  | Micronesia | + |
| KSA | Kosrae |  | Micronesia | + |
| PNI | Pohnpei |  | Micronesia | + |
| ULI | Ulithi |  | Micronesia | + |
| YAP | Yap |  | Micronesia | + |
| BZY | Bălți |  | Moldova | + |
| RMO | Chisinau | Chișinău | Moldova |  |
| MCM | Monaco |  | Monaco | + |
| LTI | Altai |  | Mongolia | + |
| AVK | Arvaikheer |  | Mongolia | + |
| UUN | Baruun Urt |  | Mongolia | + |
| BYN | Bayankhongor |  | Mongolia | + |
| UGA | Bulgan |  | Mongolia | + |
| HBU | Bulgan, Mongolia |  | Mongolia | + |
| COQ | Choibalsan |  | Mongolia | + |
| DLZ | Dalanzadgad |  | Mongolia | + |
| ERT | Erdenet |  | Mongolia | + |
| HTM | Hatgal |  | Mongolia | + |
| UGT | Khankhongor |  | Mongolia | + |
| KHR | Kharkhorin |  | Mongolia | + |
| HVD | Khovd |  | Mongolia | + |
| HJT | Khujirt |  | Mongolia | + |
| MXW | Mandalgobi |  | Mongolia | + |
| MXV | Mörön, Mongolia |  | Mongolia | + |
| ULG | Ölgii |  | Mongolia | + |
| UNR | Öndörkhaan |  | Mongolia | + |
| TNZ | Tosontsengel |  | Mongolia | + |
| TSZ | Tsetserleg |  | Mongolia | + |
| UBN | Ulaanbaatar | Oulan-Bator | Mongolia | + |
| ULN | Ulaanbaatar | Oulan-Bator | Mongolia | + |
| ULO | Ulaangom |  | Mongolia | + |
| ULZ | Uliastai |  | Mongolia | + |
| IVG | Berane |  | Montenegro | + |
| TGD | Podgorica |  | Montenegro |  |
| TIV | Tivat |  | Montenegro |  |
| MNI | Montserrat |  | Montserrat | + |
| AGA | Agadir |  | Morocco |  |
| NDR | Al Aaroui |  | Morocco |  |
| AHU | Al Hoceima |  | Morocco | + |
| GMD | Ben Slimane |  | Morocco | + |
| BEM | Beni Mellal | Béni Mellal | Morocco |  |
| UAR | Bouarfa |  | Morocco | + |
| CMN | Casablanca |  | Morocco |  |
| ERH | Errachidia |  | Morocco |  |
| ESU | Essaouira |  | Morocco |  |
| GLN | Guelmim |  | Morocco | + |
| NNA | Kenitra |  | Morocco | + |
| RAK | Marrakech |  | Morocco |  |
| MEK | Meknes |  | Morocco | + |
| OZZ | Ouarzazate |  | Morocco |  |
| OUD | Oujda |  | Morocco |  |
| RBA | Rabat |  | Morocco |  |
| FEZ | Saïss |  | Morocco |  |
| TTA | Tan Tan |  | Morocco |  |
| TNG | Tangier |  | Morocco |  |
| TTU | Tétouan |  | Morocco |  |
| OZG | Zagora |  | Morocco |  |
| AME | Alto Molocue |  | Mozambique | + |
| ANO | Angoche |  | Mozambique | + |
| BZB | Bazaruto Island |  | Mozambique | + |
| IBL | Bazaruto Island |  | Mozambique | + |
| BEW | Beira |  | Mozambique | + |
| BCW | Benguera Island |  | Mozambique | + |
| CMZ | Caia |  | Mozambique | + |
| VPY | Chimoio |  | Mozambique | + |
| TGS | Chokwé |  | Mozambique | + |
| FXO | Cuamba |  | Mozambique | + |
| VJQ | Gurue |  | Mozambique | + |
| IBO | Ibo |  | Mozambique | + |
| IHC | Inhaca |  | Mozambique | + |
| INH | Inhambane |  | Mozambique | + |
| IMG | Inhaminga |  | Mozambique | + |
| VXC | Lichinga |  | Mozambique | + |
| LBM | Luabo |  | Mozambique | + |
| LFB | Lumbo |  | Mozambique | + |
| MJS | Maganja |  | Mozambique | + |
| MPM | Maputo |  | Mozambique |  |
| RRM | Marromeu |  | Mozambique | + |
| MZB | Mocímboa da Praia |  | Mozambique | + |
| MTU | Montepuez |  | Mozambique | + |
| MUD | Mueda |  | Mozambique | + |
| MNC | Nacala |  | Mozambique | + |
| APL | Nampula |  | Mozambique | + |
| NND | Nangade |  | Mozambique | + |
| LMZ | Palma, Mozambique |  | Mozambique | + |
| PEB | Pebane |  | Mozambique | + |
| POL | Pemba |  | Mozambique | + |
| PDD | Ponta do Ouro |  | Mozambique | + |
| UEL | Quelimane |  | Mozambique | + |
| NTC | Santa Carolina |  | Mozambique | + |
| TET | Tete |  | Mozambique | + |
| VNX | Vilankulo |  | Mozambique | + |
| VJB | Xai-Xai |  | Mozambique | + |
| VBA | Aeng |  | Myanmar | + |
| NYU | Bagan |  | Myanmar | + |
| BMO | Banmaw |  | Myanmar | + |
| VBP | Bokpyinn |  | Myanmar | + |
| TVY | Dawei |  | Myanmar | + |
| SRU | Falam |  | Myanmar | + |
| GAW | Gangaw |  | Myanmar | + |
| GWA | Gwa |  | Myanmar | + |
| HEH | Heho |  | Myanmar | + |
| HEB | Hinthada |  | Myanmar | + |
| HOX | Homalin |  | Myanmar | + |
| PAA | Hpa-N |  | Myanmar | + |
| KMV | Kalay |  | Myanmar | + |
| KHM | Kanti |  | Myanmar | + |
| KAW | Kawthoung |  | Myanmar | + |
| KET | Kengtung |  | Myanmar | + |
| KYP | Kyaukpyu |  | Myanmar | + |
| KYT | Kyauktu |  | Myanmar | + |
| LSH | Lashio |  | Myanmar | + |
| LIW | Loikaw |  | Myanmar | + |
| MWQ | Magway |  | Myanmar | + |
| MGU | Manaung |  | Myanmar | + |
| MDL | Mandalay |  | Myanmar | + |
| VBC | Mandalay |  | Myanmar | + |
| MNU | Mawlamyine |  | Myanmar | + |
| MOE | Momeik |  | Myanmar | + |
| MOG | Mong Hsat |  | Myanmar | + |
| MGK | Mong Tong |  | Myanmar | + |
| NYW | Monywa |  | Myanmar | + |
| MGZ | Myeik |  | Myanmar | + |
| MYT | Myitkyina |  | Myanmar | + |
| NMS | Namsang |  | Myanmar | + |
| NMT | Namtu |  | Myanmar | + |
| NYT | Naypyitaw |  | Myanmar | + |
| PPU | Pa Pun |  | Myanmar | + |
| PKK | Pakhokku |  | Myanmar | + |
| BSX | Pathein |  | Myanmar | + |
| PAU | Pauk |  | Myanmar | + |
| PBU | Putao |  | Myanmar | + |
| PRU | Pye |  | Myanmar | + |
| AKY | Sittwe |  | Myanmar | + |
| THL | Tachileik |  | Myanmar | + |
| SNW | Thandwe |  | Myanmar | + |
| TIO | Tilin |  | Myanmar | + |
| RGN | Yangon | Rangoun | Myanmar | + |
| XYE | Ye |  | Myanmar | + |
| AIW | Ai-Ais |  | Namibia | + |
| ADI | Arandis |  | Namibia | + |
| BQI | Bagani |  | Namibia | + |
| GOG | Gobabis |  | Namibia | + |
| GFY | Grootfontein |  | Namibia | + |
| HAL | Halali |  | Namibia | + |
| KAS | Karasburg |  | Namibia | + |
| MPA | Katima Mulilo |  | Namibia | + |
| KMP | Keetmanshoop |  | Namibia | + |
| LUD | Luderitz |  | Namibia | + |
| MQG | Midgard |  | Namibia | + |
| OKU | Mokuti |  | Namibia | + |
| MJO | Mount Etjo |  | Namibia | + |
| LHU | Muneambuanas |  | Namibia | + |
| NNI | Namutoni |  | Namibia | + |
| OKF | Okaukuejo |  | Namibia | + |
| OMG | Omega |  | Namibia | + |
| OND | Ondangwa |  | Namibia | + |
| OPW | Opuwa |  | Namibia | + |
| OMD | Oranjemund |  | Namibia | + |
| OHI | Oshakati |  | Namibia | + |
| OTJ | Otjiwarongo |  | Namibia | + |
| RHN | Rosh Pinah |  | Namibia | + |
| NDU | Rundu |  | Namibia | + |
| SZM | Sesriem |  | Namibia | + |
| SWP | Swakopmund |  | Namibia | + |
| TCY | Terrace Bay |  | Namibia | + |
| TSB | Tsumeb |  | Namibia | + |
| WVB | Walvis Bay |  | Namibia | + |
| ERS | Windhoek |  | Namibia | + |
| WDH | Windhoek |  | Namibia |  |
| INU | Nauru |  | Nauru | + |
| BGL | Baglung |  | Nepal | + |
| BIT | Baitadi |  | Nepal | + |
| BJH | Bajhang |  | Nepal | + |
| BJU | Bajura |  | Nepal | + |
| BDP | Bhadrapur |  | Nepal | + |
| BWA | Bhairahawa |  | Nepal | + |
| BHR | Bharatpur |  | Nepal | + |
| BHP | Bhojpur |  | Nepal | + |
| BIR | Biratnagar |  | Nepal | + |
| DNP | Dang |  | Nepal | + |
| DAP | Darchula |  | Nepal | + |
| DHI | Dhangarhi |  | Nepal | + |
| DOP | Dolpa |  | Nepal | + |
| GKH | Gorkha |  | Nepal | + |
| JKR | Janakpur |  | Nepal | + |
| JIR | Jiri |  | Nepal | + |
| JMO | Jomsom |  | Nepal | + |
| JUM | Jumla |  | Nepal | + |
| KTM | Kathmandu | Katmandou | Nepal | + |
| LDN | Lamidanda |  | Nepal | + |
| LTG | Langtang |  | Nepal | + |
| LUA | Lukla |  | Nepal | + |
| XMG | Mahendranagar |  | Nepal | + |
| MEY | Meghauli |  | Nepal | + |
| SYH | Namche Bazaar |  | Nepal | + |
| KEP | Nepalgunj |  | Nepal | + |
| NGX | Ngawal |  | Nepal | + |
| PPL | Phaplu |  | Nepal | + |
| PHH | Pokhara |  | Nepal | + |
| PKR | Pokhara |  | Nepal | + |
| RJB | Rajbiraj |  | Nepal | + |
| RHP | Ramechhap |  | Nepal | + |
| RPA | Rolpa |  | Nepal | + |
| RUK | Rukumkot |  | Nepal | + |
| RUM | Rumjatar |  | Nepal | + |
| FEB | Sanfebagar |  | Nepal | + |
| SIH | Silgadi Doti |  | Nepal | + |
| SIF | Simara |  | Nepal | + |
| IMK | Simikot |  | Nepal | + |
| SKH | Surkhet |  | Nepal | + |
| TPJ | Taplejung |  | Nepal | + |
| TPU | Tikapur |  | Nepal | + |
| TMI | Tumling Tar |  | Nepal | + |
| AMS | Amsterdam |  | Netherlands |  |
| DHR | Den Helder |  | Netherlands | + |
| EIN | Eindhoven |  | Netherlands |  |
| ENS | Enschede |  | Netherlands | + |
| GRQ | Groningen |  | Netherlands |  |
| LWR | Leeuwarden |  | Netherlands | + |
| LEY | Lelystad |  | Netherlands | + |
| MST | Maastricht |  | Netherlands |  |
| GLZ | Rijen |  | Netherlands | + |
| RTM | Rotterdam |  | Netherlands |  |
| UDE | Uden |  | Netherlands | + |
| WOE | Woensdrecht |  | Netherlands | + |
| ILP | Île des Pins |  | New Caledonia | + |
| KNQ | Koné |  | New Caledonia | + |
| KOC | Koumac |  | New Caledonia | + |
| LIF | Lifou |  | New Caledonia | + |
| PUV | Malabou |  | New Caledonia | + |
| MEE | Maré |  | New Caledonia | + |
| PDC | Népoui |  | New Caledonia | + |
| GEA | Nouméa |  | New Caledonia | + |
| NOU | Nouméa |  | New Caledonia |  |
| UVE | Ouvéa |  | New Caledonia | + |
| TGJ | Tiga |  | New Caledonia | + |
| TOU | Touho |  | New Caledonia | + |
| BMY | Waala |  | New Caledonia | + |
| ALR | Alexandra |  | New Zealand | + |
| ASG | Ashburton |  | New Zealand | + |
| AKL | Auckland |  | New Zealand |  |
| MHB | Auckland |  | New Zealand | + |
| BHE | Blenheim |  | New Zealand |  |
| CHT | Chatham Islands |  | New Zealand |  |
| CHC | Christchurch |  | New Zealand |  |
| CMV | Coromandel |  | New Zealand | + |
| DGR | Dargaville |  | New Zealand | + |
| DUD | Dunedin |  | New Zealand |  |
| FGL | Fox |  | New Zealand | + |
| WHO | Franz Josef |  | New Zealand | + |
| GIS | Gisborne |  | New Zealand |  |
| GTN | Glentanner |  | New Zealand | + |
| GBZ | Great Barrier Island |  | New Zealand | + |
| GMN | Greymouth |  | New Zealand | + |
| HLZ | Hamilton |  | New Zealand |  |
| HKK | Hokitika |  | New Zealand |  |
| IVC | Invercargill |  | New Zealand |  |
| KKO | Kaikohe |  | New Zealand | + |
| KBZ | Kaikoura |  | New Zealand | + |
| KAT | Kaitaia |  | New Zealand |  |
| KKE | Kerikeri |  | New Zealand |  |
| TEU | Manapouri |  | New Zealand | + |
| AMZ | Manurewa |  | New Zealand | + |
| MRO | Masterton |  | New Zealand | + |
| MTA | Matamata |  | New Zealand | + |
| MFN | Milford Sound |  | New Zealand | + |
| MZP | Motueka |  | New Zealand | + |
| MON | Mount Cook |  | New Zealand | + |
| NPE | Napier |  | New Zealand |  |
| NSN | Nelson |  | New Zealand |  |
| NPL | New Plymouth |  | New Zealand |  |
| OAM | Oamaru |  | New Zealand | + |
| SZS | Oban, New Zealand |  | New Zealand | + |
| OHA | Ohakea |  | New Zealand | + |
| PMR | Palmerston North |  | New Zealand |  |
| PPQ | Paraparaumu |  | New Zealand | + |
| PCN | Picton |  | New Zealand | + |
| ZQN | Queenstown |  | New Zealand |  |
| RAG | Raglan |  | New Zealand | + |
| ROT | Rotorua |  | New Zealand |  |
| KTF | Takaka |  | New Zealand | + |
| TUO | Taupo |  | New Zealand |  |
| TRG | Tauranga |  | New Zealand |  |
| TMZ | Thames |  | New Zealand | + |
| TIU | Timaru |  | New Zealand |  |
| TKZ | Tokoroa |  | New Zealand | + |
| TWZ | Twizel |  | New Zealand | + |
| WIK | Waiheke Island |  | New Zealand | + |
| WIR | Wairoa |  | New Zealand | + |
| WKA | Wanaka |  | New Zealand |  |
| WAG | Wanganui |  | New Zealand |  |
| WLG | Wellington |  | New Zealand |  |
| WSZ | Westport |  | New Zealand |  |
| WHK | Whakatāne |  | New Zealand |  |
| WRE | Whangarei |  | New Zealand |  |
| WTZ | Whitianga |  | New Zealand | + |
| BEF | Bluefields |  | Nicaragua | + |
| BZA | Bonanza |  | Nicaragua | + |
| RNI | Corn Island |  | Nicaragua | + |
| RFS | La Rosita |  | Nicaragua | + |
| MGA | Managua |  | Nicaragua |  |
| PUZ | Puerto Cabezas |  | Nicaragua | + |
| NCR | San Carlos, Nicaragua |  | Nicaragua | + |
| SIU | Siuna |  | Nicaragua | + |
| ECI | Tola |  | Nicaragua | + |
| WSP | Waspam |  | Nicaragua | + |
| AJY | Agadez |  | Niger | + |
| RLT | Arlit |  | Niger | + |
| MFQ | Maradi |  | Niger | + |
| NIM | Niamey |  | Niger | + |
| THZ | Tahoua |  | Niger | + |
| ZND | Zinder |  | Niger | + |
| ABV | Abuja |  | Nigeria |  |
| AKR | Akure |  | Nigeria | + |
| ABB | Asaba |  | Nigeria | + |
| BCU | Bauchi |  | Nigeria | + |
| BNI | Benin City |  | Nigeria | + |
| CBQ | Calabar |  | Nigeria | + |
| ENU | Enugu |  | Nigeria | + |
| GMO | Gombe |  | Nigeria | + |
| IBA | Ibadan |  | Nigeria | + |
| ILR | Ilorin |  | Nigeria | + |
| JOS | Jos |  | Nigeria | + |
| KAD | Kaduna |  | Nigeria | + |
| KAN | Kano |  | Nigeria | + |
| DKA | Katsina |  | Nigeria | + |
| LOS | Lagos |  | Nigeria |  |
| MIU | Maiduguri |  | Nigeria | + |
| MDI | Makurdi |  | Nigeria | + |
| MXJ | Minna |  | Nigeria | + |
| QOW | Owerri |  | Nigeria | + |
| PHC | Port Harcourt |  | Nigeria | + |
| PHG | Port Harcourt |  | Nigeria | + |
| SKO | Sokoto |  | Nigeria | + |
| QUO | Uyo |  | Nigeria | + |
| QRW | Warri |  | Nigeria | + |
| YOL | Yola |  | Nigeria | + |
| ZAR | Zaria |  | Nigeria | + |
| IUE | Niue |  | Niue | + |
| NLK | Norfolk Island |  | Norfolk Island | + |
| RGO | Chongjin |  | North Korea | + |
| FNJ | Pyongyang |  | North Korea | + |
| YJS | Samjiyŏn |  | North Korea | + |
| DSO | Sondok |  | North Korea | + |
| UJU | Uiju |  | North Korea | + |
| WOS | Wonsan |  | North Korea | + |
| OHD | Ohrid |  | North Macedonia | + |
| SKP | Skopje |  | North Macedonia |  |
| ROP | Rota |  | Northern Mariana Islands | + |
| SPN | Saipan | Saïpan | Northern Mariana Islands |  |
| TIQ | Tinian |  | Northern Mariana Islands | + |
| AES | Ålesund |  | Norway |  |
| ALF | Alta |  | Norway |  |
| ANX | Andenes |  | Norway |  |
| MOL | Årø |  | Norway |  |
| BJF | Båtsfjord |  | Norway |  |
| BGO | Bergen |  | Norway |  |
| BVG | Berlevåg |  | Norway |  |
| BOO | Bodø |  | Norway |  |
| BNN | Brønnøy |  | Norway |  |
| EVE | Evenes |  | Norway |  |
| FDE | Førde |  | Norway | + |
| FRO | Florø |  | Norway |  |
| GLL | Gol |  | Norway | + |
| HMR | Hamar |  | Norway | + |
| HFT | Hammerfest |  | Norway |  |
| HAA | Hasvik |  | Norway | + |
| HVG | Honningsvåg |  | Norway |  |
| HAU | Karmøy |  | Norway |  |
| KKN | Kirkenes |  | Norway |  |
| KRS | Kristiansand |  | Norway |  |
| KSU | Kvernberget |  | Norway |  |
| LKL | Lakselv |  | Norway |  |
| LKN | Leknes |  | Norway |  |
| LYR | Longyearbyen |  | Norway |  |
| BDU | Målselv |  | Norway |  |
| MEH | Mehamn |  | Norway |  |
| MQN | Mo i Rana |  | Norway |  |
| MJF | Mosjøen |  | Norway |  |
| OSY | Namsos |  | Norway | + |
| NTB | Notodden |  | Norway | + |
| OSL | Oslo |  | Norway |  |
| RRS | Røros |  | Norway |  |
| RVK | Rørvik |  | Norway |  |
| RET | Røst |  | Norway | + |
| OLA | Ørland |  | Norway |  |
| HOV | Ørsta |  | Norway |  |
| SOJ | Sørkjosen |  | Norway |  |
| SDN | Sandane |  | Norway | + |
| TRF | Sandefjord |  | Norway |  |
| SSJ | Sandnessjøen |  | Norway |  |
| SOG | Sogndal |  | Norway | + |
| SVG | Stavanger |  | Norway |  |
| SKN | Stokmarknes |  | Norway |  |
| SRP | Stord |  | Norway |  |
| SVJ | Svolvær |  | Norway |  |
| TOS | Tromsø |  | Norway |  |
| TRD | Trondheim |  | Norway |  |
| VRY | Værøy |  | Norway | + |
| VDS | Vadsø |  | Norway |  |
| VAW | Vardø |  | Norway |  |
| AOM | Adam |  | Oman | + |
| MNH | Al Masna'ah |  | Oman | + |
| BJQ | Bahja |  | Oman | + |
| RMB | Buraimi |  | Oman | + |
| BYB | Dibba Al Baya |  | Oman | + |
| DQM | Duqm |  | Oman | + |
| JNJ | Duqm |  | Oman | + |
| FAU | Fahud |  | Oman | + |
| RNM | Ghaba |  | Oman | + |
| KHS | Khasab |  | Oman | + |
| LKW | Lekhwair |  | Oman | + |
| OMM | Marmul |  | Oman | + |
| MSH | Masirah |  | Oman | + |
| UKH | Mukhaizna |  | Oman | + |
| MCT | Muscat | Mascate | Oman |  |
| SLL | Salalah |  | Oman | + |
| OHS | Suhar |  | Oman | + |
| TTH | Thumrait |  | Oman | + |
| BDN | Badin |  | Pakistan | + |
| WGB | Bahawalnagar |  | Pakistan | + |
| BHV | Bahawalpur |  | Pakistan | + |
| BHW | Bhagatanwala |  | Pakistan | + |
| BHC | Bhurban |  | Pakistan | + |
| REQ | Chagai |  | Pakistan | + |
| CHB | Chilas |  | Pakistan | + |
| CJL | Chitral |  | Pakistan | + |
| DDU | Dadu |  | Pakistan | + |
| DBA | Dalbandin |  | Pakistan | + |
| DEA | Dera Ghazi Khan |  | Pakistan | + |
| DSK | Dera Ismael Khan |  | Pakistan | + |
| LYP | Faisalabad |  | Pakistan | + |
| GIL | Gilgit |  | Pakistan | + |
| GRT | Gujrat |  | Pakistan | + |
| GWD | Gwadar |  | Pakistan | + |
| HDD | Hyderabad, Pakistan |  | Pakistan | + |
| ISB | Islamabad |  | Pakistan |  |
| JAG | Jacobabad |  | Pakistan | + |
| ATG | Kamra |  | Pakistan | + |
| KCF | Kandanwari |  | Pakistan | + |
| KHI | Karachi |  | Pakistan | + |
| KDD | Khuzdar |  | Pakistan | + |
| OHT | Kohat |  | Pakistan | + |
| LHE | Lahore |  | Pakistan |  |
| LRG | Loralai |  | Pakistan | + |
| XJM | Mangla |  | Pakistan | + |
| MWD | Mianwali |  | Pakistan | + |
| MJD | Moenjodaro |  | Pakistan | + |
| MUX | Multan |  | Pakistan | + |
| MFG | Muzaffarabad |  | Pakistan | + |
| WNS | Nawabashah |  | Pakistan | + |
| ORW | Ormara Raik |  | Pakistan | + |
| PJG | Panjgur |  | Pakistan | + |
| PAJ | Parachinar |  | Pakistan | + |
| PSI | Pasni |  | Pakistan | + |
| PEW | Peshawar |  | Pakistan | + |
| UET | Quetta |  | Pakistan | + |
| RYK | Rahim Yar Khan |  | Pakistan | + |
| RAZ | Rawalakot |  | Pakistan | + |
| SDT | Saidu Sharif |  | Pakistan | + |
| SGI | Sargodha |  | Pakistan | + |
| RZS | Sawan |  | Pakistan | + |
| SYW | Sehwan Sharif |  | Pakistan | + |
| SKT | Sialkot |  | Pakistan | + |
| SBQ | Sibi |  | Pakistan | + |
| MPD | Sindhri |  | Pakistan | + |
| KDU | Skardu |  | Pakistan | + |
| SUL | Sui |  | Pakistan | + |
| SKZ | Sukkur |  | Pakistan | + |
| TFT | Taftan |  | Pakistan | + |
| TLB | Tarbela |  | Pakistan | + |
| TUK | Turbat |  | Pakistan | + |
| WAF | Waana |  | Pakistan | + |
| ZIZ | Zamzama |  | Pakistan | + |
| PZH | Zhob |  | Pakistan | + |
| ROR | Palau |  | Palau | + |
| ZDM | Ramallah |  | Palestinian Territory | + |
| ACU | Achutupu |  | Panama | + |
| PAC | Albrook |  | Panama |  |
| SAX | Boca de Sábalo |  | Panama | + |
| CTE | Cartí |  | Panama | + |
| CHX | Changuinola |  | Panama |  |
| CTD | Chitré |  | Panama |  |
| TUW | Coetupo |  | Panama | + |
| ONX | Colón |  | Panama |  |
| OTD | Contadora |  | Panama | + |
| DAV | David |  | Panama |  |
| ELE | El Real de Santa María |  | Panama | + |
| GHE | Garachiné |  | Panama | + |
| BOC | Isla Colón |  | Panama |  |
| NMG | Isla del Rey |  | Panama | + |
| AIL | Isla Lorenzo Bello |  | Panama | + |
| IVI | Isla Viveros |  | Panama | + |
| JQE | Jaqué |  | Panama | + |
| SIC | Las Perlas |  | Panama | + |
| MPI | Mamitupu |  | Panama | + |
| MPP | Mulatupo |  | Panama | + |
| OGM | Ogobsucum |  | Panama | + |
| BLB | Panama City |  | Panama | + |
| PTY | Panama City |  | Panama |  |
| PDM | Pedasí |  | Panama | + |
| AML | Puerto Armuelles |  | Panama | + |
| PUE | Puerto Obaldía |  | Panama | + |
| BFQ | Puerto Piña |  | Panama | + |
| RIH | Río Hato |  | Panama | + |
| NBL | San Blas |  | Panama | + |
| SYP | Santiago, Panama |  | Panama | + |
| TJC | Ticantiquí |  | Panama | + |
| CZJ | Tupile |  | Panama | + |
| PYC | Ukupseni |  | Panama | + |
| UTU | Ustupu |  | Panama | + |
| PYV | Yaviza |  | Panama | + |
| AFR | Afore |  | Papua New Guinea | + |
| AUP | Agaun |  | Papua New Guinea | + |
| AIH | Aiambak |  | Papua New Guinea | + |
| AIE | Aiome |  | Papua New Guinea | + |
| ATP | Aitape |  | Papua New Guinea | + |
| TAJ | Aitape |  | Papua New Guinea | + |
| AYU | Aiyura Valley |  | Papua New Guinea | + |
| AMF | Ama |  | Papua New Guinea | + |
| AMU | Amanab |  | Papua New Guinea | + |
| AZB | Amazon Bay |  | Papua New Guinea | + |
| KRJ | Amboin |  | Papua New Guinea | + |
| AUJ | Ambunti |  | Papua New Guinea | + |
| ADC | Andekombe |  | Papua New Guinea | + |
| AGG | Angoram |  | Papua New Guinea | + |
| AKG | Anguganak |  | Papua New Guinea | + |
| AOB | Annanberg |  | Papua New Guinea | + |
| APR | April River |  | Papua New Guinea | + |
| ARP | Aragip |  | Papua New Guinea | + |
| RAW | Arawa |  | Papua New Guinea | + |
| APP | Asapa |  | Papua New Guinea | + |
| AEK | Aseki |  | Papua New Guinea | + |
| ASZ | Asirim |  | Papua New Guinea | + |
| ABP | Atkamba |  | Papua New Guinea | + |
| AUI | Aua |  | Papua New Guinea | + |
| UAE | Aue |  | Papua New Guinea | + |
| AUV | Aumo |  | Papua New Guinea | + |
| AWB | Awaba |  | Papua New Guinea | + |
| AWR | Awar |  | Papua New Guinea | + |
| MKN | Babase |  | Papua New Guinea | + |
| VMU | Baimuru |  | Papua New Guinea | + |
| BDZ | Baindoung |  | Papua New Guinea | + |
| HYF | Bainyik |  | Papua New Guinea | + |
| OPU | Balimo |  | Papua New Guinea | + |
| BCP | Bambu |  | Papua New Guinea | + |
| BMZ | Bamu |  | Papua New Guinea | + |
| BPD | Bapi |  | Papua New Guinea | + |
| BWJ | Bawan |  | Papua New Guinea | + |
| BSP | Bensbach |  | Papua New Guinea | + |
| BWP | Bewani |  | Papua New Guinea | + |
| BAA | Bialla |  | Papua New Guinea | + |
| BPK | Biangabip |  | Papua New Guinea | + |
| BRP | Biaru |  | Papua New Guinea | + |
| BIJ | Biliau |  | Papua New Guinea | + |
| BIZ | Bimin |  | Papua New Guinea | + |
| XBN | Biniguni |  | Papua New Guinea | + |
| BNV | Boana |  | Papua New Guinea | + |
| BOV | Boang |  | Papua New Guinea | + |
| BNM | Bodinumu |  | Papua New Guinea | + |
| BMH | Bomai |  | Papua New Guinea | + |
| BOT | Bosset |  | Papua New Guinea | + |
| BRH | Brahman |  | Papua New Guinea | + |
| UBI | Buin |  | Papua New Guinea | + |
| BUA | Buka |  | Papua New Guinea | + |
| FIN | Buki |  | Papua New Guinea | + |
| BUL | Bulolo |  | Papua New Guinea | + |
| BNT | Bundi |  | Papua New Guinea | + |
| BXZ | Bunsil |  | Papua New Guinea | + |
| CGC | Cape Gloucester |  | Papua New Guinea | + |
| CPI | Cape Orford |  | Papua New Guinea | + |
| CPN | Cape Rodney |  | Papua New Guinea | + |
| CVL | Cape Vogel |  | Papua New Guinea | + |
| DOI | Castori Islets |  | Papua New Guinea | + |
| CVB | Chungribu |  | Papua New Guinea | + |
| DAO | Dabo |  | Papua New Guinea | + |
| DAU | Daru |  | Papua New Guinea | + |
| DAF | Daup |  | Papua New Guinea | + |
| DBP | Debepare |  | Papua New Guinea | + |
| MFZ | Demgulu |  | Papua New Guinea | + |
| KEG | Denglagu |  | Papua New Guinea | + |
| DER | Derim |  | Papua New Guinea | + |
| DNU | Dinangat |  | Papua New Guinea | + |
| DDM | Dodoima |  | Papua New Guinea | + |
| DOO | Dorobisoro |  | Papua New Guinea | + |
| EFG | Efogi |  | Papua New Guinea | + |
| EPT | Eliptamin |  | Papua New Guinea | + |
| EMS | Embessa |  | Papua New Guinea | + |
| EMI | Emirau |  | Papua New Guinea | + |
| EMO | Emo |  | Papua New Guinea | + |
| EGA | Engati |  | Papua New Guinea | + |
| ERE | Erave |  | Papua New Guinea | + |
| ERU | Erume |  | Papua New Guinea | + |
| ESA | Esa'ala |  | Papua New Guinea | + |
| FNE | Fane |  | Papua New Guinea | + |
| FRQ | Feramin |  | Papua New Guinea | + |
| FAQ | Frieda River |  | Papua New Guinea | + |
| FUB | Fulleborn |  | Papua New Guinea | + |
| FUM | Fuma |  | Papua New Guinea | + |
| GAR | Garaina |  | Papua New Guinea | + |
| GRL | Garasa |  | Papua New Guinea | + |
| WIU | Garove |  | Papua New Guinea | + |
| GMI | Gasmata |  | Papua New Guinea | + |
| GBC | Gasuke |  | Papua New Guinea | + |
| GEW | Gewoia |  | Papua New Guinea | + |
| GOE | Gonaili |  | Papua New Guinea | + |
| GOC | Gora |  | Papua New Guinea | + |
| GKA | Goroka |  | Papua New Guinea | + |
| GVI | Green River, Papua New Guinea |  | Papua New Guinea | + |
| GUG | Guari |  | Papua New Guinea | + |
| GLP | Gulgubip |  | Papua New Guinea | + |
| KRU | Gunim |  | Papua New Guinea | + |
| GUE | Guriaso |  | Papua New Guinea | + |
| GUR | Gurney |  | Papua New Guinea | + |
| GAP | Gusap |  | Papua New Guinea | + |
| NKN | Gwarawon |  | Papua New Guinea | + |
| HBD | Habi |  | Papua New Guinea | + |
| HEO | Haelogo |  | Papua New Guinea | + |
| HIT | Haivaro |  | Papua New Guinea | + |
| HAZ | Hatzfeldhaven |  | Papua New Guinea | + |
| HWA | Hawabango |  | Papua New Guinea | + |
| HNI | Heiweni |  | Papua New Guinea | + |
| MNP | Hermit Islands |  | Papua New Guinea | + |
| KMF | Hoieti |  | Papua New Guinea | + |
| HNN | Honinabi |  | Papua New Guinea | + |
| IMA | Iamalele |  | Papua New Guinea | + |
| IBI | Iboki |  | Papua New Guinea | + |
| IHU | Ihu |  | Papua New Guinea | + |
| IMN | Imane |  | Papua New Guinea | + |
| IMD | Imonda |  | Papua New Guinea | + |
| IDN | Indagen |  | Papua New Guinea | + |
| IOK | Iokea |  | Papua New Guinea | + |
| IOP | Ioma |  | Papua New Guinea | + |
| ITK | Itokama |  | Papua New Guinea | + |
| JAQ | Jacquinot Bay |  | Papua New Guinea | + |
| JOP | Josephstaal |  | Papua New Guinea | + |
| KBM | Kabwum |  | Papua New Guinea | + |
| KGW | Kagi |  | Papua New Guinea | + |
| AGK | Kagua |  | Papua New Guinea | + |
| KZF | Kaintiba |  | Papua New Guinea | + |
| KOR | Kakoro |  | Papua New Guinea | + |
| KDQ | Kamberatoro |  | Papua New Guinea | + |
| KAQ | Kamulai |  | Papua New Guinea | + |
| KUY | Kamusi |  | Papua New Guinea | + |
| KEX | Kanabea |  | Papua New Guinea | + |
| KNE | Kanainj |  | Papua New Guinea | + |
| KDP | Kandep |  | Papua New Guinea | + |
| KDR | Kandrian |  | Papua New Guinea | + |
| KPL | Kapal |  | Papua New Guinea | + |
| KAK | Kar |  | Papua New Guinea | + |
| KAF | Karato |  | Papua New Guinea | + |
| KMR | Karimui |  | Papua New Guinea | + |
| KRX | Karkar |  | Papua New Guinea | + |
| KSB | Kasonombe |  | Papua New Guinea | + |
| KVG | Kavieng |  | Papua New Guinea | + |
| RUU | Kawbenaberi |  | Papua New Guinea | + |
| KWO | Kawito |  | Papua New Guinea | + |
| KMA | Kerema |  | Papua New Guinea | + |
| KII | Kibuli |  | Papua New Guinea | + |
| KIE | Kieta |  | Papua New Guinea | + |
| KRI | Kikori |  | Papua New Guinea | + |
| HKN | Kimbe |  | Papua New Guinea | + |
| KIQ | Kira |  | Papua New Guinea | + |
| KSG | Kisenden |  | Papua New Guinea | + |
| KVE | Kitava |  | Papua New Guinea | + |
| UNG | Kiunga, Papua New Guinea |  | Papua New Guinea | + |
| KKD | Kokoda |  | Papua New Guinea | + |
| RAB | Kokopo |  | Papua New Guinea | + |
| KQL | Kol |  | Papua New Guinea | + |
| KCJ | Komaio |  | Papua New Guinea | + |
| HOC | Komako |  | Papua New Guinea | + |
| KOM | Komo |  | Papua New Guinea | + |
| KPM | Kompiam |  | Papua New Guinea | + |
| KMB | Konambe |  | Papua New Guinea | + |
| KPF | Kondobol |  | Papua New Guinea | + |
| KGB | Konge |  | Papua New Guinea | + |
| KPA | Kopiago |  | Papua New Guinea | + |
| KDE | Koroba |  | Papua New Guinea | + |
| KSP | Kosipe |  | Papua New Guinea | + |
| CMU | Kundiawa |  | Papua New Guinea | + |
| KGM | Kungim |  | Papua New Guinea | + |
| KUP | Kupiano |  | Papua New Guinea | + |
| KUQ | Kuri |  | Papua New Guinea | + |
| KUX | Kuyol |  | Papua New Guinea | + |
| LAB | Lab Lab |  | Papua New Guinea | + |
| LAE | Lae |  | Papua New Guinea | + |
| LMY | Lake Murray |  | Papua New Guinea | + |
| LNM | Langimar |  | Papua New Guinea | + |
| LTF | Leitre |  | Papua New Guinea | + |
| LNC | Lengbati |  | Papua New Guinea | + |
| LPN | Leron Plains |  | Papua New Guinea | + |
| LNG | Lese |  | Papua New Guinea | + |
| LGN | Linga Linga |  | Papua New Guinea | + |
| LNV | Londolovit |  | Papua New Guinea | + |
| LSJ | Long Island, Papua New Guinea |  | Papua New Guinea | + |
| LSA | Losuia |  | Papua New Guinea | + |
| LWI | Lowai |  | Papua New Guinea | + |
| LMI | Lumi |  | Papua New Guinea | + |
| MAG | Madang |  | Papua New Guinea | + |
| OPB | Maitanakunai |  | Papua New Guinea | + |
| MPG | Makini |  | Papua New Guinea | + |
| MMV | Mal |  | Papua New Guinea | + |
| MLQ | Malalaua |  | Papua New Guinea | + |
| MQO | Malam |  | Papua New Guinea | + |
| MAP | Mamai |  | Papua New Guinea | + |
| MRM | Manari |  | Papua New Guinea | + |
| MGP | Manga |  | Papua New Guinea | + |
| MFO | Manguna |  | Papua New Guinea | + |
| UUU | Manumu |  | Papua New Guinea | + |
| MAS | Manus |  | Papua New Guinea | + |
| MPF | Mapoda |  | Papua New Guinea | + |
| MWI | Maramuni |  | Papua New Guinea | + |
| MWG | Marawaka |  | Papua New Guinea | + |
| MBV | Masa |  | Papua New Guinea | + |
| MRH | May River |  | Papua New Guinea | + |
| MDU | Mendi |  | Papua New Guinea | + |
| MYX | Menyamya |  | Papua New Guinea | + |
| MXK | Mindik |  | Papua New Guinea | + |
| MZN | Minj |  | Papua New Guinea | + |
| MIS | Misima Island |  | Papua New Guinea | + |
| MPX | Miyanmin |  | Papua New Guinea | + |
| MJJ | Moki |  | Papua New Guinea | + |
| MHY | Morehead |  | Papua New Guinea | + |
| MXH | Moro |  | Papua New Guinea | + |
| OBM | Morobe |  | Papua New Guinea | + |
| GUV | Mougulu |  | Papua New Guinea | + |
| HGU | Mount Hagen |  | Papua New Guinea | + |
| LNF | Munbil |  | Papua New Guinea | + |
| MDM | Munduku |  | Papua New Guinea | + |
| MWU | Mussau |  | Papua New Guinea | + |
| NDN | Nadunumu |  | Papua New Guinea | + |
| NMN | Namane |  | Papua New Guinea | + |
| ATN | Namatanai |  | Papua New Guinea | + |
| NBA | Nambaiyufa |  | Papua New Guinea | + |
| NDI | Namudi |  | Papua New Guinea | + |
| NOO | Naoro Vilage |  | Papua New Guinea | + |
| GBF | Negarbo |  | Papua New Guinea | + |
| PPX | Nepesi |  | Papua New Guinea | + |
| NPG | Nipa |  | Papua New Guinea | + |
| IIS | Nissan |  | Papua New Guinea | + |
| NOM | Nomad River |  | Papua New Guinea | + |
| NWT | Nowata |  | Papua New Guinea | + |
| NUG | Nuguria |  | Papua New Guinea | + |
| UKU | Nuku |  | Papua New Guinea | + |
| OBX | Obo |  | Papua New Guinea | + |
| OGE | Ogeranang |  | Papua New Guinea | + |
| OKV | Okao |  | Papua New Guinea | + |
| OKP | Oksapmin |  | Papua New Guinea | + |
| OLQ | Olsobip |  | Papua New Guinea | + |
| OSE | Omora |  | Papua New Guinea | + |
| ONB | Onange |  | Papua New Guinea | + |
| RAX | Oram |  | Papua New Guinea | + |
| OSG | Ossima |  | Papua New Guinea | + |
| PLE | Paiela |  | Papua New Guinea | + |
| PAW | Pambwa |  | Papua New Guinea | + |
| PGN | Pangia |  | Papua New Guinea | + |
| PGB | Pangoa |  | Papua New Guinea | + |
| PMP | Pimaga |  | Papua New Guinea | + |
| PDI | Pindiu |  | Papua New Guinea | + |
| PNP | Popondetta |  | Papua New Guinea | + |
| POM | Port Moresby |  | Papua New Guinea |  |
| PUA | Puas |  | Papua New Guinea | + |
| PMN | Pumani |  | Papua New Guinea | + |
| WLU | Puri |  | Papua New Guinea | + |
| RBP | Rabaraba |  | Papua New Guinea | + |
| RAA | Rakanda |  | Papua New Guinea | + |
| RMN | Rumginae |  | Papua New Guinea | + |
| SBV | Sabah |  | Papua New Guinea | + |
| SFU | Safia |  | Papua New Guinea | + |
| SDI | Saidor |  | Papua New Guinea | + |
| SAM | Salamo |  | Papua New Guinea | + |
| SQT | Samarai |  | Papua New Guinea | + |
| SMH | Sapmanga |  | Papua New Guinea | + |
| TDS | Sasereme |  | Papua New Guinea | + |
| SWG | Satwag |  | Papua New Guinea | + |
| SXW | Sauren |  | Papua New Guinea | + |
| SXH | Sehulea |  | Papua New Guinea | + |
| SBC | Selbang |  | Papua New Guinea | + |
| SGK | Sengapi |  | Papua New Guinea | + |
| SPV | Sepik Plains |  | Papua New Guinea | + |
| SXA | Sialum |  | Papua New Guinea | + |
| SSS | Siassi |  | Papua New Guinea | + |
| SIL | Sila |  | Papua New Guinea | + |
| SWR | Silur |  | Papua New Guinea | + |
| SMJ | Sim |  | Papua New Guinea | + |
| SIM | Simbai |  | Papua New Guinea | + |
| NIS | Simberi |  | Papua New Guinea | + |
| SIZ | Sissano |  | Papua New Guinea | + |
| SWE | Siwea |  | Papua New Guinea | + |
| SPH | Sopu |  | Papua New Guinea | + |
| SMP | Stockholm, Papua New Guinea |  | Papua New Guinea | + |
| SBE | Suabi |  | Papua New Guinea | + |
| SKC | Suki |  | Papua New Guinea | + |
| ULE | Sule |  | Papua New Guinea | + |
| TBG | Tabubil |  | Papua New Guinea | + |
| TGL | Tagula |  | Papua New Guinea | + |
| TLW | Talasea |  | Papua New Guinea | + |
| TPI | Tapini |  | Papua New Guinea | + |
| TBQ | Tarabo |  | Papua New Guinea | + |
| TRJ | Tarakbits |  | Papua New Guinea | + |
| TIZ | Tari |  | Papua New Guinea | + |
| MPU | Tatau |  | Papua New Guinea | + |
| TWY | Tawa |  | Papua New Guinea | + |
| TKB | Tekadu |  | Papua New Guinea | + |
| TKW | Tekin |  | Papua New Guinea | + |
| TFM | Telefomin |  | Papua New Guinea | + |
| TEP | Teptep |  | Papua New Guinea | + |
| TEO | Terapo |  | Papua New Guinea | + |
| TDB | Tetebedi |  | Papua New Guinea | + |
| TFB | Tifalmin |  | Papua New Guinea | + |
| TBE | Timbunke |  | Papua New Guinea | + |
| TCK | Tinboli |  | Papua New Guinea | + |
| TLO | Tol |  | Papua New Guinea | + |
| TON | Tonu |  | Papua New Guinea | + |
| TCJ | Torembi |  | Papua New Guinea | + |
| TOK | Torokina |  | Papua New Guinea | + |
| TSW | Tsewi |  | Papua New Guinea | + |
| TSI | Tsile Tsile |  | Papua New Guinea | + |
| TFI | Tufi |  | Papua New Guinea | + |
| TLP | Tumolbil |  | Papua New Guinea | + |
| UMC | Umba |  | Papua New Guinea | + |
| BAJ | Unea |  | Papua New Guinea | + |
| UPR | Upiara |  | Papua New Guinea | + |
| URU | Uroubi |  | Papua New Guinea | + |
| UVO | Uvol |  | Papua New Guinea | + |
| VAI | Vanimo |  | Papua New Guinea | + |
| VIV | Vivigani |  | Papua New Guinea | + |
| WAO | Wabo |  | Papua New Guinea | + |
| WKN | Wakunai |  | Papua New Guinea | + |
| AGL | Wanigela |  | Papua New Guinea | + |
| WTT | Wantoat |  | Papua New Guinea | + |
| WNU | Wanuma |  | Papua New Guinea | + |
| WBM | Wapenamanda |  | Papua New Guinea | + |
| WBC | Wapolu |  | Papua New Guinea | + |
| WSU | Wasu |  | Papua New Guinea | + |
| WSA | Wasua |  | Papua New Guinea | + |
| WUM | Wasum |  | Papua New Guinea | + |
| WUG | Wau, Papua New Guinea |  | Papua New Guinea | + |
| WAJ | Wavoi Falls |  | Papua New Guinea | + |
| WEP | Weam |  | Papua New Guinea | + |
| WED | Wedau |  | Papua New Guinea | + |
| WWK | Wewak |  | Papua New Guinea | + |
| WPM | Wipim |  | Papua New Guinea | + |
| WTP | Woitape |  | Papua New Guinea | + |
| WOA | Wonenara |  | Papua New Guinea | + |
| GAZ | Woodlark |  | Papua New Guinea | + |
| WUV | Wuvulu |  | Papua New Guinea | + |
| KYX | Yalumet |  | Papua New Guinea | + |
| KPE | Yapsiei |  | Papua New Guinea | + |
| KSX | Yasuru |  | Papua New Guinea | + |
| PGE | Yegepa |  | Papua New Guinea | + |
| XYR | Yellow River |  | Papua New Guinea | + |
| YEQ | Yenkis |  | Papua New Guinea | + |
| YVD | Yeva |  | Papua New Guinea | + |
| KGH | Yongai |  | Papua New Guinea | + |
| RKU | Yule Island |  | Papua New Guinea | + |
| ZEN | Zenag |  | Papua New Guinea | + |
| ASU | Asuncion |  | Paraguay |  |
| AYO | Ayolas |  | Paraguay | + |
| BFA | Bahía Negra |  | Paraguay | + |
| AGT | Ciudad del Este |  | Paraguay | + |
| CIO | Concepción, Paraguay |  | Paraguay | + |
| ENO | Encarnación |  | Paraguay | + |
| FLM | Filadelfia |  | Paraguay | + |
| OLK | Fuerte Olimpo |  | Paraguay | + |
| ESG | Mariscal Estigarribia |  | Paraguay | + |
| PJC | Pedro Juan Caballero |  | Paraguay | + |
| PIL | Pilar |  | Paraguay | + |
| PCJ | Puerto la Victoria |  | Paraguay | + |
| PBT | Puerto Leda |  | Paraguay | + |
| VMI | Puerto Vallemí |  | Paraguay | + |
| ANS | Andahuaylas |  | Peru | + |
| AOP | Andoas |  | Peru | + |
| AQP | Arequipa |  | Peru |  |
| AYX | Atalaya |  | Peru | + |
| AYP | Ayacucho |  | Peru |  |
| BLP | Bellavista |  | Peru | + |
| CJA | Cajamarca |  | Peru |  |
| CHH | Chachapoyas |  | Peru |  |
| CGL | Chagual |  | Peru | + |
| CIX | Chiclayo |  | Peru |  |
| CHM | Chimbote |  | Peru |  |
| TDP | Corrientes, Peru |  | Peru | + |
| CUZ | Cusco |  | Peru |  |
| ALD | Fortaleza, Peru |  | Peru | + |
| HUU | Huánuco |  | Peru |  |
| ATA | Huaraz |  | Peru | + |
| IBP | Iberia |  | Peru | + |
| ILQ | Ilo |  | Peru |  |
| IQT | Iquitos |  | Peru |  |
| JAE | Jaén |  | Peru |  |
| JAU | Jauja |  | Peru |  |
| JJI | Juanjuí |  | Peru | + |
| JUL | Juliaca |  | Peru |  |
| VVN | Las Malvinas |  | Peru | + |
| LIM | Lima |  | Peru |  |
| PTL | Máncora |  | Peru | + |
| MZA | Mazamari |  | Peru | + |
| MBP | Moyobamba |  | Peru | + |
| NZC | Nazca |  | Peru |  |
| PIO | Pisco |  | Peru | + |
| PIU | Piura |  | Peru |  |
| SQU | Plaza Saposoa |  | Peru | + |
| PCL | Pucallpa |  | Peru |  |
| PEM | Puerto Maldonado |  | Peru |  |
| UMI | Quince Mil |  | Peru | + |
| RIJ | Rioja |  | Peru | + |
| RIM | Rodriguez de Mendoza |  | Peru | + |
| SJA | San Juan de Marcona |  | Peru | + |
| SYC | Shiringayoc |  | Peru | + |
| TCQ | Tacna |  | Peru |  |
| TYL | Talara |  | Peru |  |
| TPP | Tarapoto |  | Peru |  |
| TGI | Tingo María |  | Peru | + |
| TRU | Trujillo |  | Peru |  |
| TBP | Tumbes |  | Peru |  |
| UCZ | Uchiza |  | Peru | + |
| YMS | Yurimaguas |  | Peru |  |
| BCD | Bacolod |  | Philippines | + |
| BAG | Baguio |  | Philippines | + |
| BQA | Baler |  | Philippines | + |
| BSI | Balesin |  | Philippines | + |
| BSO | Basco |  | Philippines | + |
| BPH | Bislig |  | Philippines | + |
| TAG | Bohol |  | Philippines | + |
| TWT | Bongao |  | Philippines | + |
| BPA | Borongan |  | Philippines | + |
| BXU | Butuan |  | Philippines | + |
| CGY | Cagayan de Oro |  | Philippines | + |
| CYP | Calbayog |  | Philippines | + |
| CGM | Camiguin |  | Philippines | + |
| ICO | Carles |  | Philippines | + |
| CGG | Casiguran |  | Philippines | + |
| CRM | Catarman |  | Philippines | + |
| MPH | Caticlan |  | Philippines | + |
| CYZ | Cauayan |  | Philippines | + |
| SGL | Cavite |  | Philippines | + |
| CEB | Cebu |  | Philippines |  |
| CRK | Clark |  | Philippines | + |
| USU | Coron |  | Philippines | + |
| CBO | Cotabato |  | Philippines | + |
| CUJ | Culion |  | Philippines | + |
| CYU | Cuyo |  | Philippines | + |
| DTE | Daet |  | Philippines | + |
| DVO | Davao |  | Philippines | + |
| DSG | Dilasag |  | Philippines | + |
| DPL | Dipolog |  | Philippines | + |
| DGT | Dumaguete |  | Philippines | + |
| ENI | El Nido |  | Philippines | + |
| GES | General Santos |  | Philippines | + |
| IGN | Iligan |  | Philippines | + |
| ILO | Iloilo |  | Philippines | + |
| IPE | Ipil |  | Philippines | + |
| JOL | Jolo |  | Philippines | + |
| KLO | Kalibo |  | Philippines | + |
| LLC | Lal-Lo |  | Philippines | + |
| LAO | Laoag |  | Philippines | + |
| LWA | Lebak |  | Philippines | + |
| DRP | Legazpi |  | Philippines | + |
| LBX | Lubang |  | Philippines | + |
| MLP | Malabang |  | Philippines | + |
| MBO | Mamburao |  | Philippines | + |
| MNL | Manila | Manille | Philippines |  |
| CDY | Mapun |  | Philippines | + |
| XMA | Maramag |  | Philippines | + |
| MRQ | Marinduque |  | Philippines | + |
| MBT | Masbate |  | Philippines | + |
| MXI | Mati |  | Philippines | + |
| WNP | Naga |  | Philippines | + |
| OMC | Ormoc |  | Philippines | + |
| OZC | Ozamiz |  | Philippines | + |
| PAG | Pagadian |  | Philippines | + |
| PPS | Puerto Princesa |  | Philippines | + |
| TGB | Rizal |  | Philippines | + |
| RXS | Roxas |  | Philippines | + |
| SFE | San Fernando |  | Philippines | + |
| EUQ | San Jose, Philippines |  | Philippines | + |
| SJI | San Jose, Philippines |  | Philippines | + |
| SWL | San Vicente |  | Philippines | + |
| IAO | Siargao |  | Philippines | + |
| XSO | Siocon |  | Philippines | + |
| SFS | Subic Bay |  | Philippines | + |
| AAV | Surallah |  | Philippines | + |
| SUG | Surigao |  | Philippines | + |
| TBH | Tablas Island |  | Philippines | + |
| TAC | Tacloban |  | Philippines | + |
| TDG | Tandag |  | Philippines | + |
| RZP | Taytay |  | Philippines | + |
| TUG | Tuguegarao |  | Philippines | + |
| VRC | Virac |  | Philippines | + |
| ZAM | Zamboanga |  | Philippines | + |
| BZG | Bydgoszcz |  | Poland |  |
| GDN | Gdańsk |  | Poland |  |
| RZE | Jasionka |  | Poland |  |
| KTW | Katowice |  | Poland |  |
| KRK | Krakow | Cracovie | Poland |  |
| LUZ | Lublin |  | Poland |  |
| WMI | Nowy Dwór Mazowiecki |  | Poland |  |
| LCJ | Łódź |  | Poland |  |
| SZY | Olsztyn |  | Poland |  |
| POZ | Poznań |  | Poland |  |
| RDO | Radom |  | Poland |  |
| SZZ | Szczecin |  | Poland |  |
| WAW | Warsaw | Varsovie | Poland |  |
| WRO | Wrocław |  | Poland |  |
| IEG | Zielona Góra |  | Poland |  |
| BYJ | Beja |  | Portugal | + |
| BGC | Bragança |  | Portugal |  |
| CAT | Cascais |  | Portugal |  |
| CVU | Corvo |  | Portugal | + |
| FAO | Faro |  | Portugal |  |
| FNC | Funchal |  | Portugal |  |
| HOR | Horta |  | Portugal |  |
| LIS | Lisbon | Lisbonne | Portugal |  |
| PIX | Pico Island |  | Portugal |  |
| PDL | Ponta Delgada |  | Portugal |  |
| PRM | Portimão |  | Portugal |  |
| OPO | Porto |  | Portugal |  |
| TER | Praia da Vitória |  | Portugal |  |
| GRW | Santa Cruz da Graciosa |  | Portugal |  |
| FLW | Santa Cruz das Flores |  | Portugal |  |
| SJZ | Velas |  | Portugal |  |
| PXO | Vila Baleira |  | Portugal |  |
| SMA | Vila do Porto |  | Portugal |  |
| VRL | Vila Real |  | Portugal |  |
| VSE | Viseu |  | Portugal |  |
| BQN | Aguadilla |  | Puerto Rico |  |
| ARE | Arecibo |  | Puerto Rico | + |
| NRR | Ceiba |  | Puerto Rico |  |
| CPX | Culebra |  | Puerto Rico |  |
| HUC | Humacao |  | Puerto Rico | + |
| MAZ | Mayaguez |  | Puerto Rico |  |
| PSE | Ponce |  | Puerto Rico |  |
| SIG | San Juan |  | Puerto Rico |  |
| SJU | San Juan |  | Puerto Rico |  |
| VQS | Vieques |  | Puerto Rico |  |
| XJD | Al Udeid |  | Qatar | + |
| DIA | Doha |  | Qatar |  |
| DOH | Doha |  | Qatar |  |
| BTB | Betou |  | Republic of the Congo | + |
| BOE | Boundji |  | Republic of the Congo | + |
| BZV | Brazzaville |  | Republic of the Congo | + |
| DJM | Djambala |  | Republic of the Congo | + |
| DIS | Dolisie |  | Republic of the Congo | + |
| EWO | Ewo |  | Republic of the Congo | + |
| GMM | Gamboma |  | Republic of the Congo | + |
| ION | Impfondo |  | Republic of the Congo | + |
| KEE | Kelle |  | Republic of the Congo | + |
| KNJ | Kindamba |  | Republic of the Congo | + |
| LCO | Lague |  | Republic of the Congo | + |
| LKC | Lekana |  | Republic of the Congo | + |
| KMK | Makabana |  | Republic of the Congo | + |
| MKJ | Makoua |  | Republic of the Congo | + |
| MSX | Mossendjo |  | Republic of the Congo | + |
| MUY | Mouyondzi |  | Republic of the Congo | + |
| NKY | Nkayi |  | Republic of the Congo | + |
| OKG | Okoyo |  | Republic of the Congo | + |
| OUE | Ouesso |  | Republic of the Congo | + |
| FTX | Owando |  | Republic of the Congo | + |
| OLL | Oyo |  | Republic of the Congo | + |
| PNR | Pointe-Noire |  | Republic of the Congo | + |
| SIB | Sibiti |  | Republic of the Congo | + |
| SOE | Souanke |  | Republic of the Congo | + |
| ANJ | Zanaga |  | Republic of the Congo | + |
| RUN | Réunion | La Réunion | Réunion |  |
| ZSE | Saint-Pierre, Réunion |  | Réunion | + |
| ARW | Arad |  | Romania | + |
| BCM | Bacau | Bacău | Romania |  |
| BAY | Baia Mare |  | Romania | + |
| GHV | Brașov |  | Romania | + |
| BBU | Bucharest | Bucarest | Romania | + |
| OTP | Bucharest | Bucarest | Romania |  |
| CSB | Caransebeş |  | Romania | + |
| CLJ | Cluj-Napoca |  | Romania |  |
| CND | Constanța |  | Romania | + |
| CRA | Craiova |  | Romania | + |
| IAS | Iaşi |  | Romania | + |
| OMR | Oradea |  | Romania | + |
| SUJ | Satu Mare |  | Romania | + |
| SBZ | Sibiu |  | Romania | + |
| SCV | Suceava |  | Romania | + |
| TGM | Târgu Mureș |  | Romania | + |
| TSR | Timişoara |  | Romania | + |
| TCE | Tulcea |  | Romania | + |
| ABA | Abakan |  | Russia | + |
| ACS | Achinsk |  | Russia | + |
| ADH | Aldan |  | Russia | + |
| UHS | Aleksandrovsk-Sakhalinskiy |  | Russia | + |
| AMV | Amderma |  | Russia | + |
| AEM | Amgu |  | Russia | + |
| DYR | Anadyr |  | Russia | + |
| AAQ | Anapa |  | Russia | + |
| KVK | Apatity |  | Russia | + |
| ARH | Arkhangelsk |  | Russia | + |
| VKV | Arkhangelsk |  | Russia | + |
| ASF | Astrakhan |  | Russia | + |
| BWO | Balakovo |  | Russia | + |
| BAX | Barnaul | Barnaoul | Russia | + |
| BQJ | Batagay |  | Russia | + |
| BKA | Baykit |  | Russia | + |
| BGN | Belaya Gora |  | Russia | + |
| EGO | Belgorod |  | Russia | + |
| BCX | Beloretsk |  | Russia | + |
| EYK | Beloyarsky |  | Russia | + |
| EZV | Berezovo |  | Russia | + |
| OGZ | Beslan |  | Russia | + |
| BQS | Blagoveschensk |  | Russia | + |
| ODO | Bodaybo |  | Russia | + |
| BQG | Bogorodskoye |  | Russia | + |
| BGS | Boguchany |  | Russia | + |
| TGP | Bor |  | Russia | + |
| BVJ | Bovanenkovo |  | Russia | + |
| BTK | Bratsk |  | Russia | + |
| BZK | Bryansk |  | Russia | + |
| UUA | Bugulma |  | Russia | + |
| CZR | Chara |  | Russia | + |
| CSY | Cheboksary |  | Russia | + |
| CEK | Chelyabinsk | Tcheliabinsk | Russia | + |
| CEE | Cherepovets |  | Russia | + |
| CYX | Cherskiy |  | Russia | + |
| HTA | Chita | Tchita | Russia | + |
| CKH | Chokurdakh |  | Russia | + |
| DHG | Dalnegorsk |  | Russia | + |
| DLR | Dalnerechensk |  | Russia | + |
| DPT | Deputatskiy |  | Russia | + |
| DKS | Dikson |  | Russia | + |
| ESL | Elista |  | Russia | + |
| ERG | Erbogachen |  | Russia | + |
| SWV | Evensk |  | Russia | + |
| GDZ | Gelendzhik |  | Russia | + |
| RGK | Gorno-Altaysk |  | Russia | + |
| GRV | Grozny |  | Russia | + |
| IAA | Igarka |  | Russia | + |
| IRM | Igrim |  | Russia | + |
| INA | Inta |  | Russia | + |
| IKT | Irkutsk | Irkoutsk | Russia | + |
| ITU | Iturup |  | Russia | + |
| IWA | Ivanovo |  | Russia | + |
| IJK | Izhevsk |  | Russia | + |
| KGD | Kaliningrad |  | Russia | + |
| KLF | Kaluga |  | Russia | + |
| KVR | Kavalerovo |  | Russia | + |
| KZN | Kazan |  | Russia | + |
| KEJ | Kemerovo |  | Russia | + |
| KPW | Keperveem |  | Russia | + |
| KHV | Khabarovsk |  | Russia | + |
| KDY | Khandyga |  | Russia | + |
| HMA | Khanty-Mansiysk |  | Russia | + |
| HTG | Khatanga |  | Russia | + |
| MQJ | Khonuu |  | Russia | + |
| KCK | Kirensk |  | Russia | + |
| KVX | Kirov |  | Russia | + |
| KNY | Kodinsk |  | Russia | + |
| KGP | Kogalym |  | Russia | + |
| KXK | Komsomolsk-on-Amur |  | Russia | + |
| KXD | Kondinskoye |  | Russia | + |
| KMW | Kostroma |  | Russia | + |
| KSZ | Kotlas |  | Russia | + |
| KRR | Krasnodar |  | Russia | + |
| KKQ | Krasnoselkup |  | Russia | + |
| KCY | Krasnoyarsk |  | Russia | + |
| KJA | Krasnoyarsk |  | Russia | + |
| NOI | Krymsk |  | Russia | + |
| KRO | Kurgan |  | Russia | + |
| BVV | Kurilsk |  | Russia | + |
| URS | Kursk |  | Russia | + |
| KYZ | Kyzyl |  | Russia | + |
| OKT | Kzyl-Yar |  | Russia | + |
| ULK | Lensk |  | Russia | + |
| LDG | Leshukonskoye |  | Russia | + |
| LPK | Lipetsk |  | Russia | + |
| GDX | Magadan |  | Russia | + |
| IGT | Magas |  | Russia | + |
| MQF | Magnitogorsk |  | Russia | + |
| MCX | Makhachkala | Makhatchkala | Russia | + |
| KVM | Markovo |  | Russia | + |
| MRV | Mineralnyye Vody | Mineralnye Vody | Russia | + |
| MJZ | Mirny |  | Russia | + |
| CKL | Moscow | Moscou | Russia | + |
| DME | Moscow | Moscou | Russia | + |
| SVO | Moscow | Moscou | Russia | + |
| VKO | Moscow | Moscou | Russia | + |
| ZIA | Moscow | Moscou | Russia | + |
| MJY | Motygino |  | Russia | + |
| MMK | Murmansk | Mourmansk | Russia | + |
| YMK | Mys Kamennyi |  | Russia | + |
| NYM | Nadym |  | Russia | + |
| NAL | Nalchik |  | Russia | + |
| NNM | Naryan Mar |  | Russia | + |
| NFG | Nefteyugansk |  | Russia | + |
| NER | Neryungri |  | Russia | + |
| NLI | Nikolayevsk-on-Amur |  | Russia | + |
| NZG | Nizhneangarsk |  | Russia | + |
| NBC | Nizhnekamsk |  | Russia | + |
| NJC | Nizhnevartovsk | Nijnevartovsk | Russia | + |
| GOJ | Nizhny Novgorod | Nijni Novgorod | Russia | + |
| NGK | Nogliki |  | Russia | + |
| NSK | Norilsk |  | Russia | + |
| NOZ | Novokuznetsk |  | Russia | + |
| OVB | Novosibirsk |  | Russia | + |
| NUX | Novy Urengoy |  | Russia | + |
| NOJ | Noyabrsk |  | Russia | + |
| NYA | Nyagan |  | Russia | + |
| NYR | Nyurba |  | Russia | + |
| OHH | Okha |  | Russia | + |
| OHO | Okhotsk |  | Russia | + |
| ONK | Olenyok |  | Russia | + |
| OLZ | Olyokminsk |  | Russia | + |
| OMS | Omsk |  | Russia | + |
| REN | Orenburg |  | Russia | + |
| OSW | Orsk |  | Russia | + |
| PEX | Pechora |  | Russia | + |
| PEZ | Penza |  | Russia | + |
| PEE | Perm |  | Russia | + |
| PKC | Petropavlovsk-Kamchatsky | Petropavlovsk-Kamtchatski | Russia | + |
| PES | Petrozavodsk |  | Russia | + |
| PWE | Pevek |  | Russia | + |
| TLY | Plastun |  | Russia | + |
| PYJ | Polyarny |  | Russia | + |
| RZH | Preobrazheniye |  | Russia | + |
| PVS | Provideniya |  | Russia | + |
| PKV | Pskov |  | Russia | + |
| ROV | Rostov-on-Don | Rostov-sur-le-Don | Russia | + |
| RYB | Rybinsk |  | Russia | + |
| SBT | Sabetta |  | Russia | + |
| SUK | Sakkyryr |  | Russia | + |
| SLY | Salekhard |  | Russia | + |
| KUF | Samara |  | Russia | + |
| SKX | Saransk |  | Russia | + |
| GSV | Saratov |  | Russia | + |
| SYS | Saskylakh |  | Russia | + |
| VEO | Severo-Yeniseysk |  | Russia | + |
| EKS | Shakhtyorsk |  | Russia | + |
| LNX | Smolensk |  | Russia | + |
| AER | Sochi | Sotchi | Russia | + |
| CSH | Solovetsky Islands |  | Russia | + |
| GVN | Sovetskaya Gavan |  | Russia | + |
| OVS | Sovetskiy |  | Russia | + |
| SEK | Srednekolymsk |  | Russia | + |
| LED | St. Petersburg | Saint-Pétersbourg | Russia | + |
| STW | Stavropol |  | Russia | + |
| SWT | Strezhevoy |  | Russia | + |
| SUY | Suntar |  | Russia | + |
| SGC | Surgut | Sourgout | Russia | + |
| ETL | Svetlaya |  | Russia | + |
| SES | Svetlogorsk |  | Russia | + |
| SCW | Syktyvkar |  | Russia | + |
| TGK | Taganrog |  | Russia | + |
| TKM | Taksimo |  | Russia | + |
| TLK | Talakan |  | Russia | + |
| TBW | Tambov |  | Russia | + |
| TQL | Tarko-Sale |  | Russia | + |
| NEI | Terney |  | Russia | + |
| IKS | Tiksi |  | Russia | + |
| RMZ | Tobolsk |  | Russia | + |
| TOX | Tobolsk |  | Russia | + |
| TOF | Tomsk |  | Russia | + |
| TYA | Tula |  | Russia | + |
| GOY | Tura |  | Russia | + |
| THX | Turukhansk |  | Russia | + |
| KLD | Tver |  | Russia | + |
| ZZO | Tymovskoye |  | Russia | + |
| TYD | Tynda |  | Russia | + |
| TJM | Tyumen | Tioumen | Russia | + |
| UFA | Ufa | Oufa | Russia | + |
| UCT | Ukhta |  | Russia | + |
| UUD | Ulan-Ude | Oulan-Oude | Russia | + |
| ULV | Ulyanovsk |  | Russia | + |
| ULY | Ulyanovsk |  | Russia | + |
| URJ | Uray |  | Russia | + |
| UEN | Urengoy |  | Russia | + |
| USK | Usinsk |  | Russia | + |
| UIK | Ust-Ilimsk |  | Russia | + |
| UKX | Ust-Kut |  | Russia | + |
| UKG | Ust-Kuyga |  | Russia | + |
| UMS | Ust-Maya |  | Russia | + |
| USR | Ust-Nera |  | Russia | + |
| UTS | Ust-Tsylma |  | Russia | + |
| VAQ | Vanavara |  | Russia | + |
| VRI | Varandey |  | Russia | + |
| VUS | Velikiy Ustyug |  | Russia | + |
| VLU | Velikiye Luki |  | Russia | + |
| VHV | Verkhnevilyuisk |  | Russia | + |
| VYI | Vilyuisk |  | Russia | + |
| VVO | Vladivostok |  | Russia | + |
| VOG | Volgograd |  | Russia | + |
| VGD | Vologda |  | Russia | + |
| VKT | Vorkuta |  | Russia | + |
| VOZ | Voronezh |  | Russia | + |
| GYG | Yakutsk | Iakoutsk | Russia | + |
| YKS | Yakutsk | Iakoutsk | Russia | + |
| IAR | Yaroslavl | Iaroslavl | Russia | + |
| YAE | Yartsevo |  | Russia | + |
| EDN | Yedinka |  | Russia | + |
| SVX | Yekaterinburg | Iekaterinbourg | Russia | + |
| EIE | Yeniseysk |  | Russia | + |
| EIK | Yeysk |  | Russia | + |
| JOK | Yoshkar-Ola |  | Russia | + |
| DEE | Yuzhno-Kurilsk |  | Russia | + |
| UUS | Yuzhno-Sakhalinsk | Ioujno-Sakhalinsk | Russia | + |
| EYA | Zeya |  | Russia | + |
| ZIX | Zhigansk |  | Russia | + |
| ZKP | Zyryanka |  | Russia | + |
| BTQ | Butare |  | Rwanda | + |
| GYI | Gisenyi |  | Rwanda | + |
| KME | Kamembe |  | Rwanda | + |
| KGL | Kigali |  | Rwanda |  |
| RHG | Ruhengeri |  | Rwanda | + |
| SBH | St Barts | Saint-Barth | Saint Barthélemy |  |
| ASI | Ascension Island |  | Saint Helena, Ascension and Tristan da Cunha | + |
| HLE | Saint Helena |  | Saint Helena, Ascension and Tristan da Cunha | + |
| NEV | Nevis |  | Saint Kitts and Nevis | + |
| SKB | St Kitts | Saint-Kitts | Saint Kitts and Nevis |  |
| SLU | Castries |  | Saint Lucia |  |
| UVF | St Lucia | Sainte-Lucie | Saint Lucia |  |
| SFG | Grand Case |  | Saint Martin | + |
| MSB | Marigot |  | Saint Martin | + |
| MQC | Miquelon |  | Saint Pierre and Miquelon | + |
| FSP | Saint-Pierre |  | Saint Pierre and Miquelon |  |
| BQU | Bequia |  | Saint Vincent and the Grenadines | + |
| CIW | Canouan |  | Saint Vincent and the Grenadines | + |
| MQS | Mustique |  | Saint Vincent and the Grenadines | + |
| SVD | St Vincent | Saint-Vincent | Saint Vincent and the Grenadines |  |
| UNI | Union Island |  | Saint Vincent and the Grenadines | + |
| APW | Apia |  | Samoa | + |
| FGI | Apia |  | Samoa | + |
| AAU | Asau |  | Samoa | + |
| MXS | Maota |  | Samoa | + |
| PCP | Príncipe |  | São Tomé and Principe | + |
| TMS | São Tomé |  | São Tomé and Principe | + |
| AHB | Abha |  | Saudi Arabia |  |
| DMM | Ad Dammam |  | Saudi Arabia |  |
| ABT | Al-Baha |  | Saudi Arabia |  |
| AJF | Al-Jawf |  | Saudi Arabia |  |
| AKH | Al Kharj |  | Saudi Arabia | + |
| ULH | Al-Ula |  | Saudi Arabia |  |
| EJH | Al Wajh |  | Saudi Arabia |  |
| RAE | Arar |  | Saudi Arabia |  |
| SLF | As-Sulayyil |  | Saudi Arabia | + |
| BHH | Bisha |  | Saudi Arabia |  |
| DWD | Dawadmi |  | Saudi Arabia |  |
| DHA | Dhahran |  | Saudi Arabia | + |
| URY | Gurayat |  | Saudi Arabia |  |
| HAS | Hail |  | Saudi Arabia |  |
| RSI | Hanak |  | Saudi Arabia |  |
| HOF | Hofuf |  | Saudi Arabia |  |
| JED | Jeddah | Djeddah | Saudi Arabia |  |
| GIZ | Jizan |  | Saudi Arabia |  |
| KMX | Khamis Mushait |  | Saudi Arabia | + |
| KMC | King Khaled Military City |  | Saudi Arabia |  |
| MED | Medina |  | Saudi Arabia |  |
| EAM | Najran |  | Saudi Arabia |  |
| AQI | Qaisumah |  | Saudi Arabia |  |
| ELQ | Qassim |  | Saudi Arabia |  |
| RAH | Rafha |  | Saudi Arabia |  |
| RUH | Riyadh | Riyad | Saudi Arabia |  |
| NUM | Sharma |  | Saudi Arabia |  |
| SHW | Sharurah |  | Saudi Arabia |  |
| TUU | Tabuk |  | Saudi Arabia |  |
| TIF | Taif |  | Saudi Arabia |  |
| TUI | Turaif |  | Saudi Arabia |  |
| WAE | Wadi Al Dawasir |  | Saudi Arabia |  |
| YNB | Yanbu |  | Saudi Arabia |  |
| ZUL | Zilfi |  | Saudi Arabia | + |
| BXE | Bakel |  | Senegal | + |
| CSK | Cap Skirring |  | Senegal | + |
| DKR | Dakar |  | Senegal | + |
| DSS | Dakar |  | Senegal | + |
| KLC | Kaolack |  | Senegal | + |
| KGG | Kédougou |  | Senegal | + |
| KDA | Kolda |  | Senegal | + |
| NIK | Niokolo-Koba |  | Senegal | + |
| MAX | Ouro Sogui |  | Senegal | + |
| POD | Podor |  | Senegal | + |
| RDT | Richard Toll |  | Senegal | + |
| XLS | Saint Louis, Senegal |  | Senegal | + |
| SMY | Simenti |  | Senegal | + |
| TUD | Tambacounda |  | Senegal | + |
| ZIG | Ziguinchor |  | Senegal | + |
| BEG | Belgrade |  | Serbia |  |
| BJY | Belgrade |  | Serbia | + |
| KVO | Kraljevo |  | Serbia | + |
| INI | Niš |  | Serbia | + |
| UZC | Užice |  | Serbia | + |
| BDI | Bird Island |  | Seychelles | + |
| DEI | Denis Island |  | Seychelles | + |
| DES | Desroches Island |  | Seychelles | + |
| FRK | Frégate Island |  | Seychelles | + |
| PRI | Praslin Island |  | Seychelles | + |
| SEZ | Seychelles |  | Seychelles |  |
| KBS | Bo |  | Sierra Leone | + |
| FNA | Freetown |  | Sierra Leone | + |
| HGS | Freetown |  | Sierra Leone | + |
| GBK | Gbangbatok |  | Sierra Leone | + |
| KBA | Kabala |  | Sierra Leone | + |
| KEN | Kenema |  | Sierra Leone | + |
| WYE | Yengema |  | Sierra Leone | + |
| QPG | Paya Lebar |  | Singapore | + |
| XSP | Seletar |  | Singapore |  |
| SIN | Singapore | Singapour | Singapore |  |
| TGA | Western Water Catchment |  | Singapore | + |
| SXM | St Maarten | Saint-Martin | Sint Maarten |  |
| BTS | Bratislava |  | Slovakia |  |
| ILZ | Dolný Hričov |  | Slovakia | + |
| KSC | Kosice | Košice | Slovakia |  |
| LUE | Lučenec |  | Slovakia | + |
| PZY | Piešťany |  | Slovakia | + |
| TAT | Poprad |  | Slovakia | + |
| POV | Prešov |  | Slovakia | + |
| SLD | Sliač |  | Slovakia | + |
| LJU | Ljubljana |  | Slovenia |  |
| MBX | Maribor |  | Slovenia | + |
| POW | Portorož |  | Slovenia | + |
| BNY | Anua |  | Solomon Islands | + |
| ATD | Atoifi |  | Solomon Islands | + |
| AKS | Auki |  | Solomon Islands | + |
| AVU | Avu Avu |  | Solomon Islands | + |
| BAS | Ballalae |  | Solomon Islands | + |
| VEV | Barakoma |  | Solomon Islands | + |
| BPF | Batuna |  | Solomon Islands | + |
| AFT | Bila |  | Solomon Islands | + |
| CHY | Choiseul Bay |  | Solomon Islands | + |
| FRE | Fera Island |  | Solomon Islands | + |
| GTA | Gatokae |  | Solomon Islands | + |
| GZO | Gizo |  | Solomon Islands | + |
| HIR | Honiara |  | Solomon Islands | + |
| KGE | Kagau Island |  | Solomon Islands | + |
| IRA | Kirakira |  | Solomon Islands | + |
| KUE | Kolombangara |  | Solomon Islands | + |
| KWS | Kwailabesi |  | Solomon Islands | + |
| GEF | Liangia |  | Solomon Islands | + |
| LLM | Lomlom |  | Solomon Islands | + |
| MHM | Manaoba |  | Solomon Islands | + |
| RUS | Marau, Solomon Islands |  | Solomon Islands | + |
| MBU | Mbambanakira |  | Solomon Islands | + |
| MNY | Mono Island |  | Solomon Islands | + |
| MUA | Munda |  | Solomon Islands | + |
| PRS | Parasi |  | Solomon Islands | + |
| RBV | Ramata |  | Solomon Islands | + |
| RNL | Rennell Island |  | Solomon Islands | + |
| RIN | Ringi Cove |  | Solomon Islands | + |
| NNB | Santa Ana |  | Solomon Islands | + |
| SCZ | Santa Cruz Islands |  | Solomon Islands | + |
| EGM | Sege |  | Solomon Islands | + |
| NAZ | Star Harbor |  | Solomon Islands | + |
| VAO | Suavanao |  | Solomon Islands | + |
| TLG | Tulagi |  | Solomon Islands | + |
| RNA | Ulawa |  | Solomon Islands | + |
| VIU | Viru |  | Solomon Islands | + |
| XYA | Yandina |  | Solomon Islands | + |
| AAD | Adado |  | Somalia | + |
| ALU | Alula |  | Somalia | + |
| BSY | Baardheere |  | Somalia | + |
| BIB | Baidoa |  | Somalia | + |
| BLW | Beledweyne |  | Somalia | + |
| BBO | Berbera |  | Somalia | + |
| BXX | Borama |  | Somalia | + |
| BSA | Bosaso |  | Somalia | + |
| BUO | Burao |  | Somalia | + |
| CXN | Candala |  | Somalia | + |
| ERA | Erigavo |  | Somalia | + |
| HCM | Eyl |  | Somalia | + |
| GLK | Galcaio |  | Somalia | + |
| GBM | Garbaharey |  | Somalia | + |
| GSR | Gardo |  | Somalia | + |
| GGR | Garowe |  | Somalia | + |
| GUO | Guriel |  | Somalia | + |
| HGA | Hargeisa |  | Somalia | + |
| CMO | Hobyo |  | Somalia | + |
| CMS | Iskushuban |  | Somalia | + |
| KMU | Kismayo |  | Somalia | + |
| LKR | Las Khorey |  | Somalia | + |
| LGX | Luuq |  | Somalia | + |
| MGQ | Mogadishu | Mogadiscio | Somalia | + |
| AGZ | Aggeneys |  | South Africa | + |
| ALJ | Alexander Bay |  | South Africa | + |
| ADY | Alldays |  | South Africa | + |
| ASS | Arathusa |  | South Africa | + |
| GSS | Belfast, South Africa |  | South Africa | + |
| BIY | Bisho |  | South Africa | + |
| BFN | Bloemfontein |  | South Africa |  |
| UTE | Bultfontein |  | South Africa | + |
| CPT | Cape Town | Le Cap | South Africa |  |
| CDO | Cradock |  | South Africa | + |
| DUR | Durban |  | South Africa |  |
| VIR | Durban |  | South Africa | + |
| ELS | East London |  | South Africa |  |
| ELL | Ellisras |  | South Africa | + |
| EMG | Empangeni |  | South Africa | + |
| FCB | Ficksburg |  | South Africa | + |
| GRJ | George |  | South Africa |  |
| GIY | Giyani |  | South Africa | + |
| PLZ | Gqeberha |  | South Africa |  |
| HRS | Harrismith |  | South Africa | + |
| HZV | Hazyview |  | South Africa | + |
| HLW | Hluhluwe |  | South Africa | + |
| HDS | Hoedspruit |  | South Africa |  |
| TCU | Homeward |  | South Africa | + |
| INY | Inyati |  | South Africa | + |
| GCJ | Johannesburg |  | South Africa | + |
| HLA | Johannesburg |  | South Africa |  |
| JNB | Johannesburg |  | South Africa |  |
| QRA | Johannesburg |  | South Africa | + |
| KHO | Khoka Moya |  | South Africa | + |
| KIM | Kimberley |  | South Africa |  |
| KLZ | Kleinsee |  | South Africa | + |
| KXE | Klerksdorp |  | South Africa | + |
| KIG | Koingnaas |  | South Africa | + |
| KOF | Komatipoort |  | South Africa | + |
| KMH | Kuruman |  | South Africa | + |
| LAY | Ladysmith |  | South Africa | + |
| SDB | Langebaanweg |  | South Africa | + |
| LMR | Lime Acres |  | South Africa | + |
| LDZ | Londolozi |  | South Africa | + |
| LCD | Louis Trichardt |  | South Africa | + |
| MBD | Mafeking |  | South Africa |  |
| AAM | Malamala |  | South Africa | + |
| LLE | Malelane |  | South Africa | + |
| MGH | Margate |  | South Africa |  |
| MQP | Mbombela |  | South Africa |  |
| MBM | Mkambati |  | South Africa | + |
| MZQ | Mkuze |  | South Africa |  |
| MZY | Mossel Bay |  | South Africa | + |
| MWR | Motswari |  | South Africa | + |
| UTT | Mthatha |  | South Africa |  |
| DUK | Mubatuba |  | South Africa | + |
| MEZ | Musina |  | South Africa | + |
| NLP | Nelspruit |  | South Africa | + |
| NCS | Newcastle, South Africa |  | South Africa | + |
| NGL | Ngala |  | South Africa | + |
| OUH | Oudtshoorn |  | South Africa | + |
| OVG | Overberg |  | South Africa | + |
| PHW | Phalaborwa |  | South Africa |  |
| PZL | Phinda |  | South Africa | + |
| PZB | Pietermaritzburg |  | South Africa |  |
| NTY | Pilanesberg |  | South Africa | + |
| PBZ | Plettenberg Bay |  | South Africa | + |
| PTG | Polokwane |  | South Africa |  |
| AFD | Port Alfred |  | South Africa | + |
| JOH | Port St Johns |  | South Africa | + |
| PCF | Potchefstroom |  | South Africa | + |
| HPR | Pretoria |  | South Africa | + |
| PRY | Pretoria |  | South Africa | + |
| WKF | Pretoria |  | South Africa | + |
| PRK | Prieska |  | South Africa | + |
| UTW | Queenstown, South Africa |  | South Africa | + |
| RVO | Reivilo |  | South Africa | + |
| RCB | Richards Bay |  | South Africa |  |
| ROD | Robertson |  | South Africa | + |
| ZEC | Secunda |  | South Africa | + |
| SSX | Singita |  | South Africa | + |
| SIS | Sishen |  | South Africa |  |
| SZK | Skukuza |  | South Africa |  |
| SBU | Springbok |  | South Africa | + |
| THY | Thohoyandou |  | South Africa | + |
| TSD | Tshipise |  | South Africa | + |
| LTA | Tzaneen |  | South Africa | + |
| ULD | Ulundi |  | South Africa | + |
| ULX | Ulusaba |  | South Africa | + |
| UTN | Upington |  | South Africa |  |
| VRE | Vredendal |  | South Africa | + |
| VRU | Vryburg |  | South Africa | + |
| VYD | Vryheid |  | South Africa | + |
| WEL | Welkom |  | South Africa | + |
| PUS | Busan |  | South Korea |  |
| CJJ | Cheongju |  | South Korea |  |
| JCJ | Chuja |  | South Korea | + |
| JWO | Chungju |  | South Korea | + |
| TAE | Daegu |  | South Korea |  |
| KAG | Gangneung |  | South Korea | + |
| KUV | Gunsan |  | South Korea |  |
| KWJ | Gwangju |  | South Korea |  |
| CJU | Jeju City |  | South Korea |  |
| JDG | Jeju Island |  | South Korea | + |
| CHN | Jeonju |  | South Korea | + |
| CHF | Jinhae |  | South Korea | + |
| MWX | Muan |  | South Korea |  |
| OSN | Osan |  | South Korea | + |
| QJP | Pocheon |  | South Korea | + |
| KPO | Pohang |  | South Korea |  |
| HIN | Sacheon |  | South Korea |  |
| SSN | Seongnam |  | South Korea | + |
| HMY | Seosan |  | South Korea | + |
| GMP | Seoul · Gimpo |  | South Korea |  |
| ICN | Seoul · Incheon |  | South Korea |  |
| SWU | Suwon |  | South Korea | + |
| UJN | Uljin |  | South Korea | + |
| USN | Ulsan |  | South Korea |  |
| WJU | Wonju |  | South Korea |  |
| YNY | Yangyang |  | South Korea |  |
| YEC | Yecheon |  | South Korea | + |
| RSU | Yeosu |  | South Korea |  |
| AEE | Adar |  | South Sudan | + |
| JUB | Juba |  | South Sudan | + |
| MAK | Malakal |  | South Sudan | + |
| RBX | Rumbek |  | South Sudan | + |
| WUU | Wau |  | South Sudan | + |
| LCG | A Coruña | La Corogne | Spain |  |
| ABC | Albacete |  | Spain | + |
| ALC | Alicante |  | Spain |  |
| LEI | Almería |  | Spain |  |
| BJZ | Badajoz |  | Spain |  |
| BCN | Barcelona | Barcelone | Spain |  |
| BIO | Bilbao |  | Spain |  |
| RGS | Burgos |  | Spain | + |
| CDT | Castellón de la Plana |  | Spain |  |
| JCU | Ceuta |  | Spain | + |
| CQM | Ciudad Real |  | Spain | + |
| ODB | Córdoba, Spain |  | Spain | + |
| VDE | El Hierro Island |  | Spain |  |
| FUE | Fuerteventura |  | Spain |  |
| GRO | Girona |  | Spain |  |
| GRX | Granada |  | Spain |  |
| HSK | Huesca |  | Spain | + |
| IBZ | Ibiza |  | Spain |  |
| XRY | Jerez de la Frontera |  | Spain |  |
| GMZ | La Gomera |  | Spain | + |
| SPC | La Palma |  | Spain |  |
| LEU | La Seu d'Urgell |  | Spain |  |
| ACE | Lanzarote |  | Spain |  |
| LPA | Las Palmas |  | Spain |  |
| LEN | León |  | Spain |  |
| ILD | Lleida |  | Spain |  |
| RJL | Logroño |  | Spain | + |
| MAD | Madrid |  | Spain |  |
| TOJ | Madrid |  | Spain | + |
| MAH | Mahón |  | Spain |  |
| AGP | Malaga |  | Spain |  |
| MLN | Melilla |  | Spain |  |
| OZP | Morón, Spain |  | Spain | + |
| RMU | Murcia | Murcie | Spain |  |
| OVD | Oviedo |  | Spain |  |
| PMI | Palma |  | Spain |  |
| PNA | Pamplona |  | Spain |  |
| REU | Reus |  | Spain |  |
| ROZ | Rota, Spain |  | Spain | + |
| SLM | Salamanca |  | Spain |  |
| EAS | San Sebastián | Saint-Sébastien | Spain |  |
| SDR | Santander |  | Spain |  |
| SCQ | Santiago de Compostela |  | Spain |  |
| SVQ | Seville |  | Spain |  |
| TCI | Tenerife |  | Spain |  |
| TFN | Tenerife |  | Spain |  |
| TFS | Tenerife |  | Spain |  |
| TEV | Teruel |  | Spain | + |
| VLC | Valencia |  | Spain |  |
| VLL | Valladolid |  | Spain |  |
| VGO | Vigo |  | Spain |  |
| VIT | Vitoria-Gasteiz |  | Spain |  |
| ZAZ | Zaragoza |  | Spain |  |
| ADP | Ampara |  | Sri Lanka | + |
| AFK | Ampara |  | Sri Lanka | + |
| ACJ | Anuradhapura |  | Sri Lanka | + |
| BTC | Batticaloa |  | Sri Lanka | + |
| PQD | Batticaloa |  | Sri Lanka | + |
| BJT | Bentota |  | Sri Lanka | + |
| BYV | Colombo |  | Sri Lanka | + |
| CMB | Colombo |  | Sri Lanka | + |
| DGM | Colombo |  | Sri Lanka | + |
| DWO | Colombo |  | Sri Lanka | + |
| KEZ | Colombo |  | Sri Lanka | + |
| RML | Colombo |  | Sri Lanka | + |
| DBU | Dambulla |  | Sri Lanka | + |
| DIW | Dickwella |  | Sri Lanka | + |
| KCT | Galle |  | Sri Lanka | + |
| HBT | Hambantota |  | Sri Lanka | + |
| NUF | Hatton |  | Sri Lanka | + |
| IRU | Iranamadu |  | Sri Lanka | + |
| JAF | Jaffna |  | Sri Lanka | + |
| DBK | Kalpitiya |  | Sri Lanka | + |
| KTY | Kalutara |  | Sri Lanka | + |
| KDW | Kandy |  | Sri Lanka | + |
| KDZ | Kandy |  | Sri Lanka | + |
| HRI | Mattala |  | Sri Lanka | + |
| NUA | Nuwara Eliya |  | Sri Lanka | + |
| HIM | Polonnaruwa |  | Sri Lanka | + |
| AYY | Pottuvil |  | Sri Lanka | + |
| GIU | Sigiriya |  | Sri Lanka | + |
| TTW | Tissamaharama |  | Sri Lanka | + |
| THW | Trincomalee |  | Sri Lanka | + |
| TRR | Trincomalee |  | Sri Lanka | + |
| WRZ | Weerawila |  | Sri Lanka | + |
| RSS | Ad Damazin |  | Sudan | + |
| EDB | Al Dabbah |  | Sudan | + |
| ATB | Atbara |  | Sudan | + |
| BJE | Baleela |  | Sudan | + |
| DNX | Dinder |  | Sudan | + |
| DOG | Dongola |  | Sudan | + |
| ADV | El Daein |  | Sudan | + |
| ELF | El Fasher |  | Sudan | + |
| EBD | El-Obeid |  | Sudan | + |
| NUD | En Nahud |  | Sudan | + |
| EGN | Geneina |  | Sudan | + |
| HEG | Heglig |  | Sudan | + |
| KDX | Kadugli |  | Sudan | + |
| KSL | Kassala |  | Sudan | + |
| KRT | Khartoum |  | Sudan | + |
| GBU | Khashm El Girba |  | Sudan | + |
| MWE | Merowe |  | Sudan | + |
| NHF | New Halfa |  | Sudan | + |
| UYL | Nyala |  | Sudan | + |
| PZU | Port Sudan | Port-Soudan | Sudan | + |
| WHF | Wadi Halfa |  | Sudan | + |
| ZLX | Zalingei |  | Sudan | + |
| ABN | Albina |  | Suriname | + |
| LDO | Aurora, Suriname |  | Suriname | + |
| AAJ | Awaradam |  | Suriname | + |
| BTO | Botopasi |  | Suriname | + |
| DOE | Djumu-Djomoe |  | Suriname | + |
| DRJ | Drietabbetje |  | Suriname | + |
| KCB | Kasikasima |  | Suriname | + |
| MOJ | Moengo |  | Suriname | + |
| ICK | Nieuw Nickerie |  | Suriname | + |
| OEM | Paloemeu |  | Suriname | + |
| EAX | Paramaribo |  | Suriname | + |
| ORG | Paramaribo |  | Suriname | + |
| PBM | Paramaribo |  | Suriname | + |
| SMZ | Stoelmanseiland |  | Suriname | + |
| TOT | Totness |  | Suriname | + |
| AGI | Wageningen |  | Suriname | + |
| WSO | Washabo |  | Suriname | + |
| AGH | Ängelholm |  | Sweden |  |
| AJR | Arvidsjaur |  | Sweden |  |
| BLE | Borlange |  | Sweden |  |
| EKT | Eskilstuna |  | Sweden | + |
| GEV | Gällivare |  | Sweden |  |
| GOT | Göteborg |  | Sweden |  |
| GSE | Göteborg |  | Sweden | + |
| HFS | Hagfors |  | Sweden | + |
| HAD | Halmstad |  | Sweden |  |
| HMV | Hemavan |  | Sweden | + |
| HUV | Hudiksvall |  | Sweden | + |
| HLF | Hultsfred |  | Sweden | + |
| IDB | Idre |  | Sweden | + |
| JKG | Jönköping |  | Sweden |  |
| KLR | Kalmar |  | Sweden |  |
| KSK | Karlskoga |  | Sweden | + |
| KSD | Karlstad |  | Sweden |  |
| KRN | Kiruna |  | Sweden |  |
| KRF | Kramfors |  | Sweden |  |
| KID | Kristianstad |  | Sweden | + |
| LDK | Lidköping |  | Sweden | + |
| LPI | Linköping |  | Sweden |  |
| LLA | Luleå |  | Sweden |  |
| LYC | Lycksele |  | Sweden |  |
| MMX | Malmö |  | Sweden |  |
| SCR | Malung-Sälen |  | Sweden |  |
| MXX | Mora |  | Sweden |  |
| NRK | Norrköping |  | Sweden |  |
| NYO | Nyköping |  | Sweden |  |
| ORB | Örebro |  | Sweden |  |
| OER | Örnsköldsvik |  | Sweden |  |
| OSK | Oskarshamn |  | Sweden | + |
| OSD | Östersund |  | Sweden |  |
| PJA | Pajala |  | Sweden | + |
| RNB | Ronneby |  | Sweden |  |
| GVX | Sandviken |  | Sweden | + |
| SFT | Skellefteå |  | Sweden |  |
| KVB | Skövde |  | Sweden | + |
| SOO | Söderhamn |  | Sweden | + |
| ARN | Stockholm · Arlanda |  | Sweden |  |
| BMA | Stockholm · Bromma |  | Sweden |  |
| SQO | Storuman |  | Sweden | + |
| SDL | Sundsvall |  | Sweden |  |
| EVG | Sveg |  | Sweden | + |
| TYF | Torsby |  | Sweden |  |
| THN | Trollhättan |  | Sweden |  |
| UME | Umeå |  | Sweden |  |
| VST | Västerås |  | Sweden |  |
| VVK | Västervik |  | Sweden | + |
| VXO | Växjö |  | Sweden |  |
| VHM | Vilhelmina |  | Sweden |  |
| VBY | Visby |  | Sweden |  |
| BRN | Bern |  | Switzerland |  |
| BXO | Buochs |  | Switzerland | + |
| EML | Emmen |  | Switzerland | + |
| GVA | Geneva | Genève | Switzerland |  |
| LUG | Lugano |  | Switzerland |  |
| VIP | Payerne |  | Switzerland | + |
| SMV | Samedan |  | Switzerland | + |
| SIR | Sion |  | Switzerland | + |
| ACH | St. Gallen |  | Switzerland |  |
| ZRH | Zurich |  | Switzerland |  |
| SOR | Al Thaurah |  | Syria | + |
| ALP | Aleppo | Alep | Syria |  |
| DAM | Damascus | Damas | Syria |  |
| DEZ | Deir Ez-Zor |  | Syria | + |
| LTK | Latakia |  | Syria | + |
| PMS | Palmyra |  | Syria | + |
| KAC | Qamishli |  | Syria | + |
| MFK | Beigan |  | Taiwan | + |
| CYI | Chiayi |  | Taiwan | + |
| DSX | Dongsha Island |  | Taiwan | + |
| HCN | Hengchun |  | Taiwan | + |
| HSZ | Hsinchu |  | Taiwan | + |
| HUN | Hualien |  | Taiwan | + |
| KHH | Kaohsiung |  | Taiwan | + |
| KNH | Kinmen |  | Taiwan | + |
| GNI | Lüdao |  | Taiwan | + |
| LZN | Nangan |  | Taiwan | + |
| KYD | Orchid Island |  | Taiwan | + |
| MZG | Penghu |  | Taiwan | + |
| CMJ | Qimei |  | Taiwan | + |
| RMQ | Taichung |  | Taiwan | + |
| TNN | Tainan |  | Taiwan | + |
| TPE | Taipei |  | Taiwan |  |
| TSA | Taipei |  | Taiwan | + |
| TTT | Taitung |  | Taiwan | + |
| WOT | Wang'an |  | Taiwan | + |
| KQT | Bokhtar |  | Tajikistan | + |
| DYU | Dushanbe | Douchanbé | Tajikistan | + |
| LBD | Khujand | Khodjent | Tajikistan | + |
| TJU | Kulob |  | Tajikistan | + |
| ARK | Arusha |  | Tanzania | + |
| BKZ | Bukoba |  | Tanzania | + |
| PMA | Chake Chake |  | Tanzania | + |
| GTC | Chato |  | Tanzania | + |
| DAR | Dar es Salaam | Dar es Salam | Tanzania |  |
| DOD | Dodoma |  | Tanzania | + |
| GIT | Geita |  | Tanzania | + |
| GTZ | Grumeti |  | Tanzania | + |
| IRI | Iringa |  | Tanzania | + |
| KBH | Kahama |  | Tanzania | + |
| TKQ | Kigoma |  | Tanzania | + |
| JRO | Kilimanjaro |  | Tanzania | + |
| KIY | Kilwa Masoko |  | Tanzania | + |
| LKY | Lake Manyara |  | Tanzania | + |
| LDI | Lindi |  | Tanzania | + |
| MFA | Mafia Island |  | Tanzania | + |
| XMI | Masasi |  | Tanzania | + |
| MBI | Mbeya |  | Tanzania | + |
| QSI | Moshi |  | Tanzania | + |
| NPY | Mpanda |  | Tanzania | + |
| MYW | Mtwara |  | Tanzania | + |
| MUZ | Musoma |  | Tanzania | + |
| MWN | Mwadui |  | Tanzania | + |
| MWZ | Mwanza |  | Tanzania | + |
| NCH | Nachingwea |  | Tanzania | + |
| JOM | Njombe |  | Tanzania | + |
| SEU | Seronera |  | Tanzania | + |
| SHY | Shinyanga |  | Tanzania | + |
| SGX | Songea |  | Tanzania | + |
| SUT | Sumbawanga |  | Tanzania | + |
| TBO | Tabora |  | Tanzania | + |
| TGT | Tanga |  | Tanzania | + |
| ZNZ | Zanzibar |  | Tanzania |  |
| DMK | Bangkok · Don Mueang |  | Thailand |  |
| BKK | Bangkok · Suvarnabhumi |  | Thailand |  |
| BTZ | Betong |  | Thailand | + |
| BFV | Buriram |  | Thailand |  |
| CNX | Chiang Mai |  | Thailand |  |
| CEI | Chiang Rai |  | Thailand |  |
| CJM | Chumphon |  | Thailand |  |
| HDY | Hat Yai |  | Thailand |  |
| HHQ | Hua Hin |  | Thailand |  |
| KDT | Kamphaeng Saen |  | Thailand | + |
| KKC | Khon Kaen |  | Thailand |  |
| KBV | Krabi |  | Thailand |  |
| LPT | Lampang |  | Thailand |  |
| LOE | Loei |  | Thailand |  |
| KKM | Lop Buri |  | Thailand | + |
| HGN | Mae Hong Son |  | Thailand |  |
| MAQ | Mae Sot |  | Thailand |  |
| USM | Na Thon |  | Thailand |  |
| KOP | Nakhon Phanom |  | Thailand |  |
| NAK | Nakhon Ratchasima |  | Thailand | + |
| NST | Nakhon Si Thammarat |  | Thailand |  |
| NNT | Nan |  | Thailand |  |
| NAW | Narathiwat |  | Thailand |  |
| PYY | Pai |  | Thailand | + |
| PAN | Pattani |  | Thailand | + |
| PHY | Phetchabun |  | Thailand |  |
| PHS | Phitsanulok |  | Thailand |  |
| PRH | Phrae |  | Thailand | + |
| HKT | Phuket |  | Thailand |  |
| UNN | Ranong |  | Thailand |  |
| UTP | Rayong |  | Thailand |  |
| ROI | Roi Et |  | Thailand |  |
| SNO | Sakon Nakhon |  | Thailand |  |
| SGZ | Songkhla |  | Thailand | + |
| THS | Sukhothai |  | Thailand |  |
| URT | Surat Thani |  | Thailand |  |
| PXR | Surin |  | Thailand |  |
| TKT | Tak |  | Thailand | + |
| TKH | Takhli |  | Thailand | + |
| TST | Trang |  | Thailand |  |
| TDX | Trat |  | Thailand |  |
| UBP | Ubon Ratchathani |  | Thailand |  |
| UTH | Udon Thani |  | Thailand |  |
| BCH | Baucau |  | Timor-Leste | + |
| DIL | Dili |  | Timor-Leste | + |
| MPT | Maliana |  | Timor-Leste | + |
| OEC | Oecusse |  | Timor-Leste | + |
| UAI | Suai |  | Timor-Leste | + |
| AUT | Vila |  | Timor-Leste | + |
| VIQ | Viqueque |  | Timor-Leste | + |
| LFW | Lomé |  | Togo | + |
| LRL | Niamtougou |  | Togo | + |
| EUA | Eua Island |  | Tonga | + |
| HPA | Ha'apai |  | Tonga | + |
| NFO | Niuafo'ou |  | Tonga | + |
| NTT | Niuatoputapu |  | Tonga | + |
| TBU | Nuku'alofa |  | Tonga | + |
| VAV | Vava'u |  | Tonga | + |
| POS | Port of Spain |  | Trinidad and Tobago |  |
| TAB | Tobago |  | Trinidad and Tobago |  |
| DJE | Djerba |  | Tunisia | + |
| EBM | El Borma |  | Tunisia | + |
| NBE | Enfidha |  | Tunisia | + |
| GAE | Gabès |  | Tunisia | + |
| GAF | Gafsa |  | Tunisia | + |
| MIR | Monastir |  | Tunisia | + |
| SFA | Sfax |  | Tunisia | + |
| TBJ | Tabarka |  | Tunisia | + |
| TOE | Tozeur |  | Tunisia | + |
| TUN | Tunis |  | Tunisia |  |
| UAB | Adana |  | Turkey | + |
| ADF | Adiyaman |  | Turkey |  |
| AFY | Afyonkarahisar |  | Turkey | + |
| AJI | Ağri |  | Turkey |  |
| MZH | Amasya |  | Turkey | + |
| ANK | Ankara |  | Turkey | + |
| ESB | Ankara |  | Turkey |  |
| HTY | Antakya |  | Turkey |  |
| AYT | Antalya |  | Turkey |  |
| CII | Aydin |  | Turkey | + |
| BZI | Balikesir |  | Turkey |  |
| BDM | Bandirma |  | Turkey | + |
| BAL | Batman |  | Turkey |  |
| BGG | Bingöl |  | Turkey | + |
| BJV | Bodrum |  | Turkey |  |
| BXN | Bodrum |  | Turkey | + |
| CKZ | Çanakkale |  | Turkey |  |
| IGL | Çiğli |  | Turkey | + |
| TEQ | Çorlu |  | Turkey |  |
| DLM | Dalaman |  | Turkey |  |
| DNZ | Denizli |  | Turkey |  |
| DIY | Diyarbakir |  | Turkey |  |
| EDO | Edremit |  | Turkey |  |
| EZS | Elaziğ |  | Turkey |  |
| ERC | Erzincan |  | Turkey |  |
| ERZ | Erzurum |  | Turkey |  |
| AOE | Eskişehir |  | Turkey |  |
| ESK | Eskişehir |  | Turkey | + |
| GZT | Gaziantep |  | Turkey |  |
| GZP | Gazipaşa |  | Turkey |  |
| GKD | Gökçeada |  | Turkey | + |
| YKO | Hakkari |  | Turkey |  |
| IGD | Iğdir |  | Turkey |  |
| ISE | Isparta |  | Turkey |  |
| ISL | Istanbul |  | Turkey | + |
| IST | Istanbul · Istanbul Airport | Istanbul · Aéroport d’Istanbul | Turkey |  |
| SAW | Istanbul · Sabiha Gökçen | Istanbul · Sabiha-Gökçen | Turkey |  |
| ADB | Izmir |  | Turkey |  |
| KCM | Kahramanmaraş |  | Turkey |  |
| KSY | Kars |  | Turkey |  |
| KFS | Kastamonu |  | Turkey | + |
| ASR | Kayseri |  | Turkey |  |
| KCO | Kocaeli |  | Turkey | + |
| KYA | Konya |  | Turkey |  |
| KZR | Kütahya |  | Turkey | + |
| MLX | Malatya |  | Turkey |  |
| MQM | Mardin |  | Turkey |  |
| MSR | Muş |  | Turkey |  |
| NAV | Nevşehir |  | Turkey |  |
| OGU | Ordu |  | Turkey |  |
| RZV | Rize |  | Turkey |  |
| SZF | Samsun |  | Turkey |  |
| GNY | Şanliurfa |  | Turkey |  |
| IZM | Selçuk |  | Turkey | + |
| ADA | Seyhan |  | Turkey |  |
| SXZ | Siirt |  | Turkey | + |
| NOP | Sinop |  | Turkey |  |
| NKT | Şirnak |  | Turkey |  |
| VAS | Sivas |  | Turkey | + |
| COV | Tarsus |  | Turkey |  |
| TJK | Tokat |  | Turkey |  |
| TZX | Trabzon |  | Turkey |  |
| USQ | Uşak |  | Turkey | + |
| VAN | Van |  | Turkey |  |
| YEI | Yenişehir |  | Turkey |  |
| ONQ | Zonguldak |  | Turkey |  |
| ASB | Ashgabat | Achgabat | Turkmenistan | + |
| BKN | Balkanabat |  | Turkmenistan | + |
| TAZ | Daşoguz |  | Turkmenistan | + |
| KEA | Kerki |  | Turkmenistan | + |
| MYP | Mary |  | Turkmenistan | + |
| CRZ | Türkmenabat |  | Turkmenistan | + |
| KRW | Turkmenbaşy |  | Turkmenistan | + |
| GDT | Grand Turk |  | Turks and Caicos Islands | + |
| MDS | Middle Caicos |  | Turks and Caicos Islands | + |
| NCA | North Caicos |  | Turks and Caicos Islands | + |
| PIC | Pine Cay |  | Turks and Caicos Islands | + |
| PLS | Providenciales |  | Turks and Caicos Islands |  |
| SLX | Salt Cay |  | Turks and Caicos Islands | + |
| XSC | South Caicos |  | Turks and Caicos Islands | + |
| FUN | Funafuti |  | Tuvalu | + |
| SPB | Charlotte Amalie |  | U.S. Virgin Islands | + |
| SSB | Christiansted |  | U.S. Virgin Islands | + |
| SJF | Cruz Bay |  | U.S. Virgin Islands | + |
| STX | St Croix | Sainte-Croix | U.S. Virgin Islands |  |
| STT | St Thomas | Saint-Thomas | U.S. Virgin Islands |  |
| RUA | Arua |  | Uganda | + |
| EBB | Entebbe |  | Uganda |  |
| ULU | Gulu |  | Uganda | + |
| JIN | Jinja |  | Uganda | + |
| KJJ | Kampala |  | Uganda | + |
| KSE | Kasese |  | Uganda | + |
| KHX | Kihihi |  | Uganda | + |
| KXO | Kisoro |  | Uganda | + |
| KCU | Masindi |  | Uganda | + |
| MBQ | Mbarara |  | Uganda | + |
| OYG | Moyo |  | Uganda | + |
| PAF | Pakuba |  | Uganda | + |
| SRT | Soroti |  | Uganda | + |
| TRY | Tororo |  | Uganda | + |
| ERD | Berdyansk |  | Ukraine | + |
| CKC | Cherkasy |  | Ukraine | + |
| CWC | Chernivtsi |  | Ukraine | + |
| DNK | Dnipro |  | Ukraine | + |
| IFO | Ivano-Frankivsk |  | Ukraine | + |
| KCP | Kamyan'ka |  | Ukraine | + |
| KHC | Kerch |  | Ukraine | + |
| HRK | Kharkiv |  | Ukraine | + |
| KHE | Kherson |  | Ukraine | + |
| HMJ | Khmelnytskyi |  | Ukraine | + |
| KGO | Kirovograd |  | Ukraine | + |
| KRQ | Kramatorsk |  | Ukraine | + |
| KHU | Kremenchuk |  | Ukraine | + |
| KWG | Kryvyi Rih |  | Ukraine | + |
| IEV | Kyiv |  | Ukraine | + |
| KBP | Kyiv |  | Ukraine | + |
| UCK | Lutsk |  | Ukraine | + |
| LWO | Lviv |  | Ukraine | + |
| MPW | Mariupol |  | Ukraine | + |
| NLV | Mykolaiv |  | Ukraine | + |
| MXR | Myrhorod |  | Ukraine | + |
| ODS | Odesa | Odessa | Ukraine | + |
| PLV | Poltava |  | Ukraine | + |
| RWN | Rivne |  | Ukraine | + |
| UKS | Sevastopol |  | Ukraine | + |
| SIP | Simferopol |  | Ukraine | + |
| UMY | Sumy |  | Ukraine | + |
| TNL | Ternopil |  | Ukraine | + |
| UDJ | Uzhhorod |  | Ukraine | + |
| VIN | Vinnytsia |  | Ukraine | + |
| OZH | Zaporizhia |  | Ukraine | + |
| ZTR | Zhytomyr |  | Ukraine | + |
| AUH | Abu Dhabi |  | United Arab Emirates |  |
| AYM | Abu Dhabi |  | United Arab Emirates | + |
| AZI | Abu Dhabi |  | United Arab Emirates | + |
| AAN | Al Ain |  | United Arab Emirates |  |
| DHF | Al Dhafra |  | United Arab Emirates | + |
| ZDY | Delma |  | United Arab Emirates | + |
| DST | Dubai | Dubaï | United Arab Emirates | + |
| NHD | Dubai | Dubaï | United Arab Emirates | + |
| DWC | Dubai · Al Maktoum | Dubaï · Al-Maktoum | United Arab Emirates |  |
| DXB | Dubai · International | Dubaï · International | United Arab Emirates |  |
| FJR | Fujairah |  | United Arab Emirates |  |
| RKT | Ras Al Khaimah |  | United Arab Emirates |  |
| SHJ | Sharjah |  | United Arab Emirates |  |
| XSB | Sir Bani Yas |  | United Arab Emirates | + |
| ABZ | Aberdeen |  | United Kingdom |  |
| VLY | Anglesey |  | United Kingdom | + |
| BRR | Barra |  | United Kingdom |  |
| BWF | Barrow |  | United Kingdom | + |
| BHD | Belfast · City |  | United Kingdom |  |
| BFS | Belfast · International |  | United Kingdom |  |
| BBP | Bembridge |  | United Kingdom | + |
| BEB | Benbecula |  | United Kingdom |  |
| BEX | Benson |  | United Kingdom | + |
| BHX | Birmingham |  | United Kingdom |  |
| BBS | Blackbushe |  | United Kingdom | + |
| BLK | Blackpool |  | United Kingdom | + |
| BOH | Bournemouth |  | United Kingdom |  |
| ESH | Brighton |  | United Kingdom | + |
| BRS | Bristol |  | United Kingdom |  |
| BZZ | Brize Norton |  | United Kingdom | + |
| BEQ | Bury St Edmunds |  | United Kingdom | + |
| CBG | Cambridge |  | United Kingdom | + |
| CAL | Campbeltown |  | United Kingdom |  |
| CWL | Cardiff |  | United Kingdom |  |
| CAX | Carlisle |  | United Kingdom | + |
| CEG | Chester |  | United Kingdom | + |
| QUG | Chichester |  | United Kingdom | + |
| GBA | Cirencester |  | United Kingdom | + |
| COL | Coll |  | United Kingdom | + |
| CSA | Colonsay |  | United Kingdom | + |
| QCY | Coningsby |  | United Kingdom | + |
| MME | Darlington |  | United Kingdom |  |
| LDY | Derry |  | United Kingdom |  |
| DND | Dundee |  | United Kingdom |  |
| EMA | East Midlands |  | United Kingdom |  |
| EOI | Eday |  | United Kingdom |  |
| EDI | Edinburgh | Édimbourg | United Kingdom |  |
| ENK | Enniskillen |  | United Kingdom | + |
| EXT | Exeter |  | United Kingdom |  |
| FIE | Fair Isle |  | United Kingdom | + |
| FFD | Fairford |  | United Kingdom | + |
| FAB | Farnborough |  | United Kingdom | + |
| FLH | Flotta Isle |  | United Kingdom | + |
| FOA | Foula |  | United Kingdom | + |
| GLA | Glasgow |  | United Kingdom |  |
| GLO | Gloucestershire |  | United Kingdom | + |
| HUY | Grimsby |  | United Kingdom |  |
| HAW | Haverfordwest |  | United Kingdom | + |
| HYC | High Wycombe |  | United Kingdom | + |
| INV | Inverness |  | United Kingdom |  |
| ILY | Islay |  | United Kingdom |  |
| ISC | Isles of Scilly |  | United Kingdom | + |
| KNF | King's Lynn |  | United Kingdom | + |
| KOI | Kirkwall |  | United Kingdom |  |
| LKZ | Lakenheath |  | United Kingdom | + |
| LEQ | Land's End |  | United Kingdom | + |
| LBA | Leeds |  | United Kingdom |  |
| LSI | Lerwick |  | United Kingdom |  |
| LWK | Lerwick |  | United Kingdom | + |
| ADX | Leuchars |  | United Kingdom | + |
| LPL | Liverpool |  | United Kingdom |  |
| BQH | London | Londres | United Kingdom | + |
| NHT | London | Londres | United Kingdom | + |
| LCY | London · City | Londres · City | United Kingdom |  |
| LGW | London · Gatwick | Londres · Gatwick | United Kingdom |  |
| LHR | London · Heathrow | Londres · Heathrow | United Kingdom |  |
| LTN | London · Luton | Londres · Luton | United Kingdom |  |
| STN | London · Stansted | Londres · Stansted | United Kingdom |  |
| LMO | Lossiemouth |  | United Kingdom | + |
| LYX | Lydd |  | United Kingdom | + |
| MAN | Manchester |  | United Kingdom |  |
| MHZ | Mildenhall |  | United Kingdom | + |
| NCL | Newcastle |  | United Kingdom |  |
| NQY | Newquay |  | United Kingdom |  |
| NRL | North Ronaldsay |  | United Kingdom | + |
| ORM | Northampton |  | United Kingdom | + |
| NWI | Norwich |  | United Kingdom |  |
| NQT | Nottingham |  | United Kingdom | + |
| OBN | Oban, United Kingdom |  | United Kingdom | + |
| ODH | Odiham |  | United Kingdom | + |
| OXF | Oxford |  | United Kingdom | + |
| PPW | Papa Westray |  | United Kingdom | + |
| PZE | Penzance |  | United Kingdom | + |
| PSL | Perth, United Kingdom |  | United Kingdom | + |
| UPV | Pewsey |  | United Kingdom | + |
| PIK | Prestwick |  | United Kingdom |  |
| RCS | Rochester, United Kingdom |  | United Kingdom | + |
| NDY | Sanday |  | United Kingdom | + |
| SKL | Skye |  | United Kingdom | + |
| SOU | Southampton |  | United Kingdom |  |
| SEN | Southend-on-Sea |  | United Kingdom |  |
| QUY | St Ives |  | United Kingdom | + |
| SYY | Stornoway |  | United Kingdom |  |
| SOY | Stronsay |  | United Kingdom | + |
| SWS | Swansea |  | United Kingdom | + |
| TRE | Tiree |  | United Kingdom |  |
| WTN | Waddington |  | United Kingdom | + |
| WRT | Warton |  | United Kingdom | + |
| WRY | Westray |  | United Kingdom | + |
| WHS | Whalsay |  | United Kingdom | + |
| WIC | Wick |  | United Kingdom |  |
| YEO | Yeovil |  | United Kingdom | + |
| ABR | Aberdeen |  | United States |  |
| APG | Aberdeen, MD |  | United States | + |
| ABI | Abilene |  | United States |  |
| DYS | Abilene |  | United States | + |
| VJI | Abingdon |  | United States | + |
| ODM | Accident |  | United States | + |
| ADT | Ada |  | United States | + |
| ADK | Adak |  | United States |  |
| ADG | Adrian |  | United States | + |
| NRI | Afton, OK |  | United States | + |
| AFO | Afton, WY |  | United States | + |
| AIK | Aiken |  | United States | + |
| ANW | Ainsworth |  | United States | + |
| AKK | Akhiok |  | United States |  |
| KKI | Akiachak |  | United States |  |
| AKI | Akiak |  | United States |  |
| AKC | Akron |  | United States | + |
| CAK | Akron |  | United States |  |
| AKO | Akron, CO |  | United States | + |
| KQA | Akutan |  | United States |  |
| AUK | Alakanuk |  | United States |  |
| ALM | Alamogordo |  | United States | + |
| HMN | Alamogordo |  | United States | + |
| ALS | Alamosa |  | United States |  |
| ABY | Albany |  | United States |  |
| ALB | Albany |  | United States |  |
| ATO | Albany, OH |  | United States | + |
| AEL | Albert Lea |  | United States | + |
| ABQ | Albuquerque |  | United States |  |
| WKK | Aleknagik |  | United States |  |
| ALX | Alexander City |  | United States | + |
| AEX | Alexandria |  | United States |  |
| ESF | Alexandria |  | United States | + |
| AXB | Alexandria Bay |  | United States | + |
| AXN | Alexandria, MN |  | United States | + |
| AXG | Algona |  | United States | + |
| ALI | Alice |  | United States | + |
| AIV | Aliceville |  | United States | + |
| AET | Allakaket |  | United States |  |
| ABE | Allentown |  | United States |  |
| AIA | Alliance |  | United States |  |
| AMN | Alma, MI |  | United States | + |
| APN | Alpena |  | United States |  |
| ALE | Alpine |  | United States | + |
| AOO | Altoona |  | United States |  |
| AXS | Altus |  | United States | + |
| LTS | Altus |  | United States | + |
| AMA | Amarillo |  | United States |  |
| TDW | Amarillo |  | United States | + |
| ABL | Ambler |  | United States |  |
| AHH | Amery |  | United States | + |
| AMW | Ames |  | United States | + |
| AOS | Amook Bay |  | United States |  |
| OTS | Anacortes |  | United States |  |
| AKP | Anaktuvuk Pass |  | United States |  |
| ANC | Anchorage |  | United States |  |
| EDF | Anchorage |  | United States | + |
| MRI | Anchorage |  | United States |  |
| AND | Anderson |  | United States | + |
| AID | Anderson, IN |  | United States | + |
| ADR | Andrews |  | United States | + |
| AXX | Angel Fire |  | United States | + |
| LJN | Angleton |  | United States | + |
| ANQ | Angola, IN |  | United States | + |
| AGN | Angoon |  | United States |  |
| ANI | Aniak |  | United States |  |
| ARB | Ann Arbor |  | United States | + |
| ANP | Annapolis |  | United States | + |
| ANB | Anniston |  | United States | + |
| ANY | Anthony |  | United States | + |
| ATE | Antlers |  | United States | + |
| ANV | Anvik |  | United States |  |
| AAF | Apalachicola |  | United States | + |
| APV | Apple Valley |  | United States | + |
| ATW | Appleton |  | United States |  |
| AHF | Arapahoe |  | United States | + |
| ACV | Arcata |  | United States |  |
| ARC | Arctic Village |  | United States |  |
| ADM | Ardmore |  | United States | + |
| AHD | Ardmore |  | United States | + |
| ATS | Artesia |  | United States | + |
| CKK | Ash Flat |  | United States | + |
| AVL | Asheville |  | United States |  |
| AHM | Ashland, OR |  | United States | + |
| ASX | Ashland, WI |  | United States | + |
| ASY | Ashley |  | United States | + |
| JFN | Ashtabula |  | United States | + |
| ASE | Aspen |  | United States |  |
| AST | Astoria |  | United States | + |
| AHN | Athens, GA |  | United States | + |
| MMI | Athens, TN |  | United States | + |
| AKB | Atka |  | United States |  |
| ATL | Atlanta |  | United States |  |
| FTY | Atlanta |  | United States | + |
| PDK | Atlanta |  | United States |  |
| AIO | Atlantic |  | United States | + |
| ACY | Atlantic City |  | United States |  |
| ATT | Atmautluak |  | United States |  |
| ATK | Atqasuk |  | United States |  |
| ATU | Attu, AK |  | United States | + |
| AUO | Auburn, AL |  | United States | + |
| AUN | Auburn, CA |  | United States | + |
| LEW | Auburn, ME |  | United States | + |
| AGS | Augusta |  | United States |  |
| AUG | Augusta |  | United States |  |
| DNL | Augusta |  | United States | + |
| BFK | Aurora |  | United States | + |
| AUZ | Aurora, IL |  | United States | + |
| AUS | Austin |  | United States |  |
| AUM | Austin, MN |  | United States | + |
| ASQ | Austin, NV |  | United States | + |
| AVX | Avalon |  | United States | + |
| AVO | Avon Park |  | United States | + |
| BGT | Bagdad, AZ |  | United States | + |
| BGE | Bainbridge |  | United States | + |
| BKE | Baker City |  | United States | + |
| BFL | Bakersfield |  | United States |  |
| BWI | Baltimore |  | United States |  |
| MTN | Baltimore |  | United States | + |
| BDY | Bandon |  | United States | + |
| BGR | Bangor |  | United States |  |
| BNG | Banning |  | United States | + |
| BHB | Bar Harbor |  | United States |  |
| BNF | Baranof |  | United States | + |
| BRY | Bardstown |  | United States | + |
| BNL | Barnwell |  | United States | + |
| MPV | Barre |  | United States | + |
| BTI | Barter Island |  | United States |  |
| BVO | Bartlesville |  | United States | + |
| BOW | Bartow |  | United States | + |
| BVX | Batesville, AR |  | United States | + |
| HLB | Batesville, IN |  | United States | + |
| BTR | Baton Rouge |  | United States |  |
| BTL | Battle Creek |  | United States | + |
| BAM | Battle Mountain |  | United States | + |
| BDE | Baudette |  | United States | + |
| BBC | Bay City |  | United States | + |
| HPY | Baytown |  | United States | + |
| BCC | Bear Creek |  | United States | + |
| BIE | Beatrice |  | United States | + |
| BTY | Beatty |  | United States | + |
| BFT | Beaufort |  | United States | + |
| BMT | Beaumont |  | United States | + |
| BPT | Beaumont |  | United States |  |
| WBQ | Beaver |  | United States |  |
| BFP | Beaver Falls |  | United States | + |
| BKW | Beckley |  | United States |  |
| NVN | Beckwourth |  | United States | + |
| BED | Bedford |  | United States |  |
| BFR | Bedford, IN |  | United States | + |
| NIR | Beeville |  | United States | + |
| KBE | Bell Island |  | United States | + |
| ACB | Bellaire |  | United States | + |
| BCS | Belle Chasse |  | United States | + |
| BLV | Belleville |  | United States |  |
| BLI | Bellingham |  | United States |  |
| BLM | Belmar |  | United States | + |
| BVU | Beluga |  | United States | + |
| BJI | Bemidji |  | United States |  |
| BTN | Bennettsville |  | United States | + |
| BBB | Benson, MN |  | United States | + |
| BEH | Benton Harbor |  | United States | + |
| XNA | Bentonville |  | United States |  |
| BML | Berlin, NH |  | United States | + |
| UDD | Bermuda Dunes |  | United States | + |
| BET | Bethel |  | United States |  |
| JBT | Bethel |  | United States | + |
| BTT | Bettles |  | United States |  |
| BVY | Beverly |  | United States | + |
| RBF | Big Bear |  | United States | + |
| BGQ | Big Lake |  | United States | + |
| BMX | Big Mountain |  | United States | + |
| XFT | Big Pine Key |  | United States | + |
| BPI | Big Piney |  | United States | + |
| WBR | Big Rapids |  | United States | + |
| HCA | Big Spring |  | United States | + |
| BIL | Billings |  | United States |  |
| BIX | Biloxi |  | United States | + |
| BGM | Binghamton |  | United States |  |
| KBC | Birch Creek |  | United States |  |
| BHM | Birmingham |  | United States |  |
| BSQ | Bisbee |  | United States | + |
| BIH | Bishop |  | United States |  |
| BIS | Bismarck |  | United States |  |
| BCB | Blacksburg |  | United States | + |
| BKT | Blackstone |  | United States | + |
| BWL | Blackwell |  | United States | + |
| BYW | Blakely Island |  | United States |  |
| BDG | Blanding |  | United States | + |
| BID | Block Island |  | United States |  |
| BMI | Bloomington |  | United States |  |
| BMG | Bloomington, IN |  | United States | + |
| BLF | Bluefield |  | United States | + |
| BLH | Blythe |  | United States | + |
| BYH | Blytheville |  | United States | + |
| HKA | Blytheville |  | United States | + |
| BCT | Boca Raton |  | United States | + |
| BXA | Bogalusa |  | United States | + |
| BOI | Boise |  | United States |  |
| BNW | Boone |  | United States | + |
| BGD | Borger |  | United States | + |
| BXS | Borrego Springs |  | United States | + |
| BAD | Bossier City |  | United States | + |
| BNH | Boston |  | United States | + |
| BOS | Boston |  | United States |  |
| BSW | Boswell Bay |  | United States | + |
| WBU | Boulder |  | United States | + |
| BLD | Boulder City |  | United States |  |
| BYA | Boundary |  | United States | + |
| BTF | Bountiful |  | United States | + |
| BWG | Bowling Green |  | United States | + |
| APH | Bowling Green, VA |  | United States | + |
| BWM | Bowman |  | United States | + |
| BZN | Bozeman |  | United States |  |
| BFD | Bradford |  | United States |  |
| BDF | Bradford, IL |  | United States | + |
| BBD | Brady |  | United States | + |
| BRD | Brainerd |  | United States |  |
| BKG | Branson |  | United States |  |
| PLK | Branson |  | United States | + |
| BWC | Brawley |  | United States | + |
| BZT | Brazoria |  | United States | + |
| BKD | Breckenridge |  | United States | + |
| PWT | Bremerton |  | United States | + |
| KTS | Brevig Mission |  | United States |  |
| CKB | Bridgeport |  | United States |  |
| BDR | Bridgeport, CT |  | United States | + |
| BMC | Brigham City |  | United States | + |
| TTO | Britton |  | United States | + |
| BDX | Broadus |  | United States | + |
| BBW | Broken Bow |  | United States | + |
| BOK | Brookings, OR |  | United States | + |
| BKX | Brookings, SD |  | United States | + |
| BRO | Brownsville |  | United States |  |
| BWD | Brownwood |  | United States | + |
| BQK | Brunswick |  | United States |  |
| NHZ | Brunswick, ME |  | United States | + |
| CFD | Bryan |  | United States | + |
| BCE | Bryce Canyon |  | United States | + |
| BXK | Buckeye |  | United States | + |
| BKC | Buckland |  | United States |  |
| BUF | Buffalo |  | United States |  |
| BYG | Buffalo, WY |  | United States | + |
| BFG | Bullfrog |  | United States | + |
| IFP | Bullhead City |  | United States | + |
| BUR | Burbank |  | United States |  |
| BYI | Burley |  | United States | + |
| BRL | Burlington |  | United States |  |
| BTV | Burlington |  | United States |  |
| MVW | Burlington, WA |  | United States | + |
| BNO | Burns |  | United States | + |
| BUB | Burwell |  | United States | + |
| BUM | Butler, MO |  | United States | + |
| BTP | Butler, PA |  | United States | + |
| BTM | Butte |  | United States |  |
| CAD | Cadillac |  | United States | + |
| CIR | Cairo, IL |  | United States | + |
| CDW | Caldwell |  | United States | + |
| CXL | Calexico |  | United States | + |
| LTW | California, MD |  | United States | + |
| CLR | Calipatria |  | United States | + |
| CTO | Calverton |  | United States | + |
| CGE | Cambridge, MD |  | United States | + |
| CDH | Camden, AR |  | United States | + |
| CDN | Camden, SC |  | United States | + |
| VOK | Camp Douglas |  | United States | + |
| SYL | Camp Roberts |  | United States | + |
| ADW | Camp Springs |  | United States | + |
| IUA | Canandaigua |  | United States | + |
| CDL | Candle |  | United States | + |
| CTK | Canton |  | United States | + |
| UMM | Cantwell |  | United States | + |
| CGI | Cape Girardeau |  | United States |  |
| LUR | Cape Lisburne |  | United States |  |
| EHM | Cape Newenham |  | United States | + |
| CZP | Cape Pole |  | United States | + |
| CZF | Cape Romanzof |  | United States | + |
| WSF | Cape Sarichef |  | United States | + |
| MDH | Carbondale |  | United States | + |
| CAR | Caribou |  | United States | + |
| CLD | Carlsbad |  | United States |  |
| CNM | Carlsbad |  | United States |  |
| TZC | Caro |  | United States | + |
| CZT | Carrizo Springs |  | United States | + |
| CIN | Carroll |  | United States | + |
| CSN | Carson City |  | United States | + |
| SOP | Carthage |  | United States | + |
| CGZ | Casa Grande |  | United States | + |
| ICS | Cascade |  | United States | + |
| CZK | Cascade Locks |  | United States | + |
| CPR | Casper |  | United States |  |
| OOA | Cedar |  | United States | + |
| CDC | Cedar City |  | United States |  |
| CDK | Cedar Key |  | United States | + |
| CID | Cedar Rapids |  | United States |  |
| CWS | Center Island |  | United States |  |
| GHM | Centerville |  | United States | + |
| CEM | Central |  | United States |  |
| ENL | Centralia, IL |  | United States | + |
| CDR | Chadron |  | United States |  |
| CIK | Chalkyitsik |  | United States |  |
| CHL | Challis |  | United States | + |
| CMI | Champaign |  | United States |  |
| WCR | Chandalar Lake |  | United States | + |
| CNU | Chanute |  | United States | + |
| CCY | Charles City |  | United States | + |
| CHS | Charleston |  | United States |  |
| CRW | Charleston |  | United States |  |
| CLT | Charlotte |  | United States |  |
| CHO | Charlottesville |  | United States |  |
| CYM | Chatham |  | United States |  |
| CHA | Chattanooga |  | United States |  |
| CYF | Chefornak |  | United States |  |
| CLS | Chehalis |  | United States | + |
| CEX | Chena Hot Springs |  | United States | + |
| NCN | Chenega |  | United States |  |
| HCW | Cheraw |  | United States | + |
| KCN | Chernofski Harbor |  | United States | + |
| CKA | Cherokee |  | United States | + |
| VAK | Chevak |  | United States |  |
| CYS | Cheyenne |  | United States |  |
| LOT | Chicago |  | United States | + |
| PWK | Chicago |  | United States | + |
| MDW | Chicago · Midway |  | United States |  |
| ORD | Chicago · O'Hare |  | United States |  |
| CHK | Chickasha |  | United States | + |
| CKX | Chicken |  | United States |  |
| CIC | Chico |  | United States | + |
| CEF | Chicopee |  | United States | + |
| KBW | Chignik |  | United States | + |
| KCG | Chignik |  | United States |  |
| KCL | Chignik Flats |  | United States | + |
| KCQ | Chignik Lake |  | United States |  |
| CDS | Childress |  | United States | + |
| CHZ | Chiloquin |  | United States | + |
| CNO | Chino |  | United States | + |
| CZN | Chisana |  | United States | + |
| CZO | Chistochina |  | United States | + |
| CXC | Chitina |  | United States | + |
| CHU | Chuathbaluk |  | United States |  |
| CVG | Cincinnati |  | United States |  |
| LUK | Cincinnati |  | United States |  |
| IRC | Circle |  | United States |  |
| CHP | Circle Hot Springs |  | United States | + |
| JID | City of Industry |  | United States | + |
| CNH | Claremont |  | United States | + |
| ICL | Clarinda |  | United States | + |
| CLP | Clarks Point |  | United States |  |
| CKM | Clarksdale |  | United States | + |
| CKV | Clarksville |  | United States | + |
| CAO | Clayton |  | United States | + |
| CLW | Clearwater |  | United States | + |
| CEU | Clemson |  | United States | + |
| BKL | Cleveland |  | United States | + |
| CGF | Cleveland |  | United States | + |
| CLE | Cleveland |  | United States |  |
| CFT | Clifton |  | United States | + |
| CWI | Clinton, IA |  | United States | + |
| CTZ | Clinton, NC |  | United States | + |
| CLK | Clinton, OK |  | United States | + |
| CSM | Clinton, OK |  | United States | + |
| CLI | Clintonville |  | United States | + |
| CVN | Clovis |  | United States |  |
| CVS | Clovis |  | United States | + |
| CLG | Coalinga |  | United States | + |
| CTH | Coatesville |  | United States | + |
| COF | Cocoa Beach |  | United States | + |
| COD | Cody |  | United States |  |
| COE | Coeur d'Alene |  | United States | + |
| CFV | Coffeyville |  | United States | + |
| KCC | Coffman Cove |  | United States |  |
| CBK | Colby |  | United States | + |
| CDB | Cold Bay |  | United States |  |
| CXF | Coldfoot |  | United States | + |
| COM | Coleman |  | United States | + |
| CGS | College Park |  | United States | + |
| CLL | College Station |  | United States |  |
| KCR | Colorado Creek |  | United States | + |
| AFF | Colorado Springs |  | United States | + |
| COS | Colorado Springs |  | United States |  |
| CAE | Columbia |  | United States |  |
| COU | Columbia |  | United States |  |
| CUB | Columbia |  | United States | + |
| COA | Columbia, CA |  | United States | + |
| MRC | Columbia, TN |  | United States | + |
| CBM | Columbus |  | United States | + |
| CMH | Columbus |  | United States |  |
| CSG | Columbus |  | United States |  |
| GTR | Columbus |  | United States |  |
| LCK | Columbus |  | United States |  |
| OSU | Columbus |  | United States | + |
| UBS | Columbus |  | United States | + |
| CLU | Columbus, IN |  | United States | + |
| OLU | Columbus, NE |  | United States | + |
| CUS | Columbus, NM |  | United States | + |
| CPM | Compton |  | United States | + |
| CCR | Concord |  | United States |  |
| USA | Concord |  | United States |  |
| CON | Concord, NH |  | United States | + |
| CNK | Concordia, KS |  | United States | + |
| CEV | Connersville |  | United States | + |
| JLA | Cooper Landing |  | United States | + |
| COP | Cooperstown |  | United States | + |
| CZC | Copper Center |  | United States | + |
| CRO | Corcoran |  | United States | + |
| CDV | Cordova |  | United States |  |
| CKU | Cordova |  | United States | + |
| CRX | Corinth |  | United States | + |
| DUF | Corolla |  | United States | + |
| CRP | Corpus Christi |  | United States |  |
| NGP | Corpus Christi |  | United States | + |
| NGW | Corpus Christi |  | United States | + |
| CRS | Corsicana |  | United States | + |
| CEZ | Cortez |  | United States |  |
| CTX | Cortland |  | United States | + |
| CVO | Corvallis |  | United States | + |
| CTW | Cottonwood |  | United States | + |
| COT | Cotulla |  | United States | + |
| CIL | Council |  | United States | + |
| CBF | Council Bluffs |  | United States | + |
| CGA | Craig |  | United States |  |
| CIG | Craig, CO |  | United States | + |
| CCG | Crane |  | United States | + |
| CKR | Crane Island |  | United States | + |
| CEC | Crescent City |  | United States |  |
| CSE | Crested Butte |  | United States | + |
| CSQ | Creston, IA |  | United States | + |
| CEW | Crestview |  | United States | + |
| EGI | Crestview |  | United States | + |
| CKD | Crooked Creek |  | United States |  |
| CKN | Crookston |  | United States | + |
| CTY | Cross City |  | United States | + |
| CRT | Crossett |  | United States | + |
| CSV | Crossville |  | United States | + |
| CUH | Cushing |  | United States | + |
| CTB | Cut Bank |  | United States | + |
| DAG | Daggett |  | United States | + |
| DCK | Dahl Creek |  | United States | + |
| DGN | Dahlgren |  | United States | + |
| DHT | Dalhart |  | United States | + |
| RBD | Dallas |  | United States | + |
| ADS | Dallas Addison |  | United States |  |
| DFW | Dallas/Fort Worth |  | United States |  |
| DAL | Dallas · Love Field |  | United States |  |
| DNN | Dalton |  | United States | + |
| DXR | Danbury |  | United States | + |
| DSV | Dansville |  | United States | + |
| DAN | Danville |  | United States | + |
| DNV | Danville, IL |  | United States | + |
| DVN | Davenport |  | United States | + |
| DAY | Dayton |  | United States |  |
| FFO | Dayton |  | United States | + |
| MGY | Dayton |  | United States | + |
| DAB | Daytona Beach |  | United States |  |
| SCC | Deadhorse |  | United States |  |
| DTH | Death Valley |  | United States | + |
| DEC | Decatur |  | United States |  |
| DTR | Decatur |  | United States |  |
| DCU | Decatur, AL |  | United States | + |
| DEH | Decorah |  | United States | + |
| DHB | Deer Harbor |  | United States |  |
| DRG | Deering |  | United States |  |
| DFI | Defiance |  | United States | + |
| DLF | Del Rio |  | United States | + |
| DRT | Del Rio |  | United States | + |
| BIG | Delta Junction |  | United States | + |
| DJN | Delta Junction |  | United States | + |
| DTA | Delta, UT |  | United States | + |
| DMN | Deming |  | United States | + |
| MCL | Denali Park |  | United States | + |
| PNX | Denison |  | United States | + |
| DNS | Denison, IA |  | United States | + |
| SYN | Dennison |  | United States | + |
| APA | Denver |  | United States | + |
| BJC | Denver |  | United States |  |
| DEN | Denver |  | United States |  |
| DRI | DeRidder |  | United States | + |
| DSM | Des Moines |  | United States |  |
| DSI | Destin |  | United States |  |
| VPS | Destin |  | United States |  |
| DET | Detroit | Détroit | United States | + |
| DTW | Detroit | Détroit | United States |  |
| YIP | Detroit | Détroit | United States | + |
| DTL | Detroit Lakes |  | United States | + |
| DVL | Devils Lake |  | United States |  |
| DIK | Dickinson |  | United States |  |
| DLG | Dillingham |  | United States |  |
| DLN | Dillon, MT |  | United States | + |
| DLL | Dillon, SC |  | United States | + |
| DIO | Diomede |  | United States |  |
| DDC | Dodge City |  | United States |  |
| DHN | Dothan |  | United States |  |
| DUG | Douglas |  | United States | + |
| DGL | Douglas, AZ |  | United States | + |
| DGW | Douglas, WY |  | United States | + |
| DOV | Dover |  | United States |  |
| DYL | Doylestown |  | United States | + |
| DRU | Drummond |  | United States | + |
| DRE | Drummond Island |  | United States | + |
| DBN | Dublin, GA |  | United States | + |
| PSK | Dublin, VA |  | United States | + |
| DUJ | Dubois |  | United States |  |
| DBS | Dubois, ID |  | United States | + |
| DBQ | Dubuque |  | United States |  |
| DPG | Dugway Proving Ground |  | United States | + |
| DLH | Duluth |  | United States |  |
| DUC | Duncan, OK |  | United States | + |
| DKK | Dunkirk |  | United States | + |
| MHS | Dunsmuir |  | United States | + |
| AMK | Durango |  | United States | + |
| DRO | Durango |  | United States |  |
| DUA | Durant |  | United States | + |
| EAA | Eagle |  | United States |  |
| ELA | Eagle Lake |  | United States | + |
| EGP | Eagle Pass |  | United States | + |
| EGV | Eagle River |  | United States | + |
| EGE | Eagle Vail |  | United States |  |
| FRG | East Farmingdale |  | United States | + |
| HTO | East Hampton |  | United States | + |
| ECA | East Tawas |  | United States | + |
| ETN | Eastland |  | United States | + |
| ESN | Easton, MD |  | United States | + |
| ESW | Easton, WA |  | United States | + |
| MMT | Eastover |  | United States | + |
| ESD | Eastsound |  | United States |  |
| WDN | Eastsound |  | United States |  |
| EAU | Eau Claire |  | United States |  |
| EDE | Edenton |  | United States | + |
| EDA | Edna Bay |  | United States |  |
| EDW | Edwards |  | United States | + |
| EEK | Eek |  | United States |  |
| EGX | Egegik |  | United States |  |
| KKU | Ekuk |  | United States | + |
| KEK | Ekwok |  | United States | + |
| NJK | El Centro |  | United States | + |
| ELD | El Dorado |  | United States |  |
| EDK | El Dorado, KS |  | United States | + |
| EMT | El Monte |  | United States | + |
| ELP | El Paso |  | United States |  |
| RQO | El Reno |  | United States | + |
| GCD | Electric City |  | United States | + |
| ELV | Elfin Cove |  | United States |  |
| ELI | Elim |  | United States |  |
| MOS | Elim |  | United States | + |
| ECG | Elizabeth City |  | United States | + |
| EKX | Elizabethtown |  | United States | + |
| ELK | Elk City |  | United States | + |
| EKI | Elkhart |  | United States | + |
| EKN | Elkins |  | United States | + |
| EKO | Elko |  | United States |  |
| ELW | Ellamar |  | United States | + |
| ELN | Ellensburg |  | United States | + |
| ELM | Elmira |  | United States |  |
| LYU | Ely, MN |  | United States | + |
| ELY | Ely, NV |  | United States | + |
| BLU | Emigrant Gap |  | United States | + |
| EMK | Emmonak |  | United States |  |
| EMP | Emporia |  | United States | + |
| END | Enid |  | United States | + |
| WDG | Enid |  | United States | + |
| ETS | Enterprise |  | United States | + |
| HBH | Entrance Island |  | United States | + |
| EPH | Ephrata |  | United States | + |
| ERI | Erie |  | United States |  |
| ERR | Errol |  | United States | + |
| ESC | Escanaba |  | United States |  |
| ESO | Espanola |  | United States | + |
| EST | Estherville |  | United States | + |
| EUF | Eufaula |  | United States | + |
| EUG | Eugene |  | United States |  |
| UCE | Eunice |  | United States | + |
| EKA | Eureka |  | United States | + |
| EUE | Eureka, NV |  | United States | + |
| EVW | Evanston |  | United States | + |
| EVV | Evansville |  | United States |  |
| EVM | Eveleth |  | United States | + |
| PAE | Everett |  | United States |  |
| EXI | Excursion Inlet |  | United States |  |
| EIL | Fairbanks |  | United States | + |
| FAI | Fairbanks |  | United States |  |
| FBK | Fairbanks |  | United States | + |
| MTX | Fairbanks |  | United States | + |
| FBY | Fairbury |  | United States | + |
| SUU | Fairfield |  | United States | + |
| FFL | Fairfield, IA |  | United States | + |
| FRM | Fairmont |  | United States | + |
| FLX | Fallon |  | United States | + |
| NFL | Fallon |  | United States | + |
| FMH | Falmouth |  | United States | + |
| FAK | False Island |  | United States | + |
| KFP | False Pass |  | United States |  |
| FWL | Farewell |  | United States | + |
| FAR | Fargo |  | United States |  |
| FBL | Faribault |  | United States | + |
| FMN | Farmington |  | United States |  |
| FAM | Farmington, MO |  | United States | + |
| FAY | Fayetteville |  | United States |  |
| FYV | Fayetteville, AR |  | United States | + |
| FYM | Fayetteville, TN |  | United States | + |
| FFM | Fergus Falls |  | United States | + |
| FIL | Fillmore |  | United States | + |
| FDY | Findlay |  | United States | + |
| FID | Fishers Island |  | United States | + |
| FLG | Flagstaff |  | United States |  |
| FLT | Flat |  | United States | + |
| FNT | Flint |  | United States |  |
| FLP | Flippin |  | United States | + |
| FLO | Florence |  | United States |  |
| FMU | Florence, OR |  | United States | + |
| NHX | Foley |  | United States | + |
| FLD | Fond du Lac, WI |  | United States | + |
| FXY | Forest City |  | United States | + |
| FCY | Forrest City |  | United States | + |
| DAA | Fort Belvoir |  | United States | + |
| LSF | Fort Benning |  | United States | + |
| BIF | Fort Bliss |  | United States | + |
| FBG | Fort Bragg |  | United States | + |
| POB | Fort Bragg |  | United States | + |
| FOB | Fort Bragg, CA |  | United States | + |
| FBR | Fort Bridger |  | United States | + |
| HOP | Fort Campbell |  | United States | + |
| FCS | Fort Carson |  | United States | + |
| GRK | Fort Cavazos |  | United States |  |
| HLR | Fort Cavazos |  | United States | + |
| FOD | Fort Dodge |  | United States |  |
| MUI | Fort Indiantown Gap |  | United States | + |
| BYS | Fort Irwin |  | United States | + |
| FTK | Fort Knox |  | United States | + |
| FLL | Fort Lauderdale |  | United States |  |
| FXE | Fort Lauderdale |  | United States | + |
| FLV | Fort Leavenworth |  | United States | + |
| TBN | Fort Leonard Wood |  | United States |  |
| GRF | Fort Lewis |  | United States | + |
| FMS | Fort Madison |  | United States | + |
| FME | Fort Meade |  | United States | + |
| FMY | Fort Myers |  | United States | + |
| RSW | Fort Myers |  | United States |  |
| FPR | Fort Pierce |  | United States | + |
| POE | Fort Polk |  | United States | + |
| FRN | Fort Richardson |  | United States | + |
| FRI | Fort Riley |  | United States | + |
| OZR | Fort Rucker |  | United States | + |
| FSK | Fort Scott |  | United States | + |
| FSI | Fort Sill |  | United States | + |
| FSM | Fort Smith |  | United States |  |
| FST | Fort Stockton |  | United States | + |
| FSU | Fort Sumner |  | United States | + |
| FWA | Fort Wayne |  | United States |  |
| SMD | Fort Wayne |  | United States | + |
| AFW | Fort Worth |  | United States | + |
| FTW | Fort Worth |  | United States |  |
| FWH | Fort Worth |  | United States | + |
| FYU | Fort Yukon |  | United States |  |
| FFT | Frankfort |  | United States | + |
| FKL | Franklin |  | United States | + |
| FKN | Franklin, VA |  | United States | + |
| FDK | Frederick, MD |  | United States | + |
| FDR | Frederick, OK |  | United States | + |
| FEP | Freeport, IL |  | United States | + |
| FET | Fremont |  | United States | + |
| FRH | French Lick |  | United States | + |
| WFK | Frenchville |  | United States | + |
| FAT | Fresno |  | United States |  |
| FCH | Fresno |  | United States | + |
| FBS | Friday Harbor |  | United States |  |
| FRD | Friday Harbor |  | United States |  |
| SSW | Friday Harbor |  | United States |  |
| FRR | Front Royal |  | United States | + |
| FRY | Fryeburg |  | United States | + |
| FUL | Fullerton |  | United States | + |
| FNR | Funter Bay |  | United States |  |
| GAB | Gabbs |  | United States | + |
| GAD | Gadsden |  | United States | + |
| GAG | Gage |  | United States | + |
| GNV | Gainesville |  | United States |  |
| GVL | Gainesville, GA |  | United States | + |
| GLE | Gainesville, TX |  | United States | + |
| GAI | Gaithersburg |  | United States | + |
| GBH | Galbraith Lake |  | United States | + |
| GAL | Galena |  | United States |  |
| GBG | Galesburg |  | United States | + |
| GQQ | Galion |  | United States | + |
| GUP | Gallup |  | United States |  |
| GLS | Galveston |  | United States | + |
| GAM | Gambell |  | United States |  |
| GCK | Garden City |  | United States |  |
| GDM | Gardner |  | United States | + |
| GYY | Gary |  | United States |  |
| GLR | Gaylord |  | United States | + |
| GED | Georgetown, DE |  | United States | + |
| GGE | Georgetown, SC |  | United States | + |
| GTY | Gettysburg |  | United States | + |
| GCC | Gillette |  | United States |  |
| AQY | Girdwood |  | United States | + |
| KGZ | Glacier Creek |  | United States | + |
| GDW | Gladwin |  | United States | + |
| GGW | Glasgow |  | United States |  |
| GLW | Glasgow, KY |  | United States | + |
| LUF | Glendale |  | United States | + |
| GWV | Glendale, WV |  | United States | + |
| GDV | Glendive |  | United States |  |
| GFL | Glens Falls |  | United States | + |
| GWS | Glenwood Springs |  | United States | + |
| GLB | Globe |  | United States | + |
| GOL | Gold Beach |  | United States | + |
| GDH | Golden Horn |  | United States | + |
| GSB | Goldsboro |  | United States | + |
| GLV | Golovin |  | United States |  |
| GNG | Gooding |  | United States | + |
| GLD | Goodland |  | United States | + |
| GNU | Goodnews |  | United States |  |
| GYR | Goodyear |  | United States | + |
| GRN | Gordon |  | United States | + |
| GVE | Gordonsville |  | United States | + |
| GSH | Goshen |  | United States | + |
| GCN | Grand Canyon |  | United States |  |
| VLE | Grand Canyon |  | United States | + |
| GCW | Grand Canyon West |  | United States | + |
| GFK | Grand Forks |  | United States |  |
| RDR | Grand Forks |  | United States | + |
| GRI | Grand Island |  | United States |  |
| GJT | Grand Junction |  | United States |  |
| GRM | Grand Marais |  | United States | + |
| GRR | Grand Rapids |  | United States |  |
| GPZ | Grand Rapids, MN |  | United States | + |
| IDH | Grangeville |  | United States | + |
| GMT | Granite Mountain |  | United States | + |
| GNT | Grants |  | United States | + |
| GTP | Grants Pass |  | United States | + |
| GTG | Grantsburg |  | United States | + |
| KGX | Grayling |  | United States |  |
| GBR | Great Barrington |  | United States | + |
| GBD | Great Bend |  | United States | + |
| GFA | Great Falls |  | United States | + |
| GTF | Great Falls |  | United States |  |
| GXY | Greeley |  | United States | + |
| GRB | Green Bay |  | United States |  |
| RVR | Green River, UT |  | United States | + |
| GCY | Greeneville |  | United States | + |
| GFD | Greenfield |  | United States | + |
| GSO | Greensboro |  | United States |  |
| GDC | Greenville |  | United States | + |
| GLH | Greenville |  | United States |  |
| GMU | Greenville |  | United States | + |
| GSP | Greenville |  | United States |  |
| PGV | Greenville |  | United States |  |
| GRE | Greenville, IL |  | United States | + |
| GVT | Greenville, TX |  | United States | + |
| GRD | Greenwood |  | United States | + |
| GWO | Greenwood, MS |  | United States | + |
| GEY | Greybull |  | United States | + |
| GON | Groton |  | United States | + |
| GUF | Gulf Shores |  | United States | + |
| GPT | Gulfport |  | United States |  |
| GKN | Gulkana |  | United States |  |
| GUC | Gunnison |  | United States |  |
| BQV | Gustavus |  | United States | + |
| GST | Gustavus |  | United States |  |
| GOK | Guthrie |  | United States | + |
| GUY | Guymon |  | United States | + |
| HGR | Hagerstown |  | United States |  |
| HNS | Haines |  | United States |  |
| HAF | Half Moon Bay |  | United States | + |
| HAB | Hamilton, AL |  | United States | + |
| HAO | Hamilton, OH |  | United States | + |
| LFI | Hampton |  | United States | + |
| HPT | Hampton, IA |  | United States | + |
| HNM | Hana |  | United States |  |
| HPV | Hanalei |  | United States | + |
| PAK | Hanapepe |  | United States |  |
| CMX | Hancock |  | United States |  |
| HVE | Hanksville |  | United States | + |
| HRL | Harlingen |  | United States |  |
| HAR | Harrisburg |  | United States | + |
| MDT | Harrisburg |  | United States |  |
| HSB | Harrisburg, IL |  | United States | + |
| HRO | Harrison |  | United States |  |
| BDL | Hartford |  | United States |  |
| HFD | Hartford |  | United States | + |
| HVS | Hartsville |  | United States | + |
| HSI | Hastings |  | United States | + |
| HNC | Hatteras |  | United States | + |
| HBG | Hattiesburg |  | United States | + |
| PIB | Hattiesburg |  | United States |  |
| HVR | Havre |  | United States |  |
| UPP | Hawi |  | United States |  |
| HWI | Hawk Inlet |  | United States | + |
| HHR | Hawthorne |  | United States |  |
| HTH | Hawthorne, NV |  | United States | + |
| HDN | Hayden |  | United States |  |
| HYS | Hays |  | United States |  |
| HYR | Hayward |  | United States | + |
| HWD | Hayward, CA |  | United States | + |
| HZL | Hazleton |  | United States | + |
| HKB | Healy Lake |  | United States | + |
| HLN | Helena |  | United States |  |
| HMT | Hemet |  | United States | + |
| HED | Herendeen Bay |  | United States | + |
| AHC | Herlong |  | United States | + |
| HES | Hermiston |  | United States | + |
| HIB | Hibbing |  | United States |  |
| HKY | Hickory |  | United States | + |
| HLC | Hill City |  | United States | + |
| ITO | Hilo |  | United States |  |
| HHH | Hilton Head Island |  | United States |  |
| LIY | Hinesville |  | United States | + |
| HBR | Hobart, OK |  | United States | + |
| HBB | Hobbs |  | United States | + |
| HOB | Hobbs |  | United States |  |
| HFF | Hoffman |  | United States | + |
| HGZ | Hogatza |  | United States | + |
| HBK | Holbrook |  | United States | + |
| HDE | Holdrege |  | United States | + |
| HLM | Holland, MI |  | United States | + |
| HYL | Hollis |  | United States |  |
| HLI | Hollister |  | United States | + |
| HWO | Hollywood |  | United States | + |
| HCR | Holy Cross |  | United States |  |
| HOM | Homer |  | United States |  |
| HST | Homestead |  | United States | + |
| HNL | Honolulu |  | United States |  |
| HNH | Hoonah |  | United States |  |
| HPB | Hooper Bay |  | United States |  |
| HQM | Hoquiam |  | United States | + |
| HOT | Hot Springs |  | United States |  |
| HSP | Hot Springs, VA |  | United States | + |
| HTL | Houghton Lake |  | United States | + |
| HUL | Houlton |  | United States | + |
| HUM | Houma |  | United States | + |
| CXO | Houston |  | United States | + |
| DWH | Houston |  | United States | + |
| EFD | Houston |  | United States | + |
| IWS | Houston |  | United States | + |
| HOU | Houston · Hobby |  | United States |  |
| IAH | Houston · Intercontinental |  | United States |  |
| HCC | Hudson |  | United States | + |
| HUS | Hughes |  | United States |  |
| HUJ | Hugo |  | United States | + |
| HUD | Humboldt |  | United States | + |
| HNB | Huntingburg |  | United States | + |
| HTS | Huntington |  | United States |  |
| HSV | Huntsville |  | United States |  |
| HUA | Huntsville |  | United States | + |
| HTV | Huntsville, TX |  | United States | + |
| HON | Huron |  | United States | + |
| HSL | Huslia |  | United States |  |
| HUT | Hutchinson |  | United States | + |
| HYA | Hyannis |  | United States |  |
| HYG | Hydaburg |  | United States |  |
| WHD | Hyder |  | United States |  |
| ICY | Icy Bay |  | United States | + |
| IDG | Ida Grove |  | United States | + |
| IDA | Idaho Falls |  | United States |  |
| IGG | Igiugig |  | United States |  |
| ILI | Iliamna |  | United States |  |
| IMM | Immokalee |  | United States | + |
| IPL | Imperial |  | United States |  |
| NRS | Imperial Beach |  | United States | + |
| IML | Imperial, NE |  | United States | + |
| IDP | Independence, KS |  | United States | + |
| INS | Indian Springs |  | United States | + |
| IDI | Indiana, PA |  | United States | + |
| IND | Indianapolis |  | United States |  |
| INL | International Falls |  | United States |  |
| IYK | Inyokern |  | United States | + |
| IOW | Iowa City |  | United States | + |
| IFA | Iowa Falls |  | United States | + |
| IRB | Iraan |  | United States | + |
| IMT | Iron Mountain |  | United States |  |
| IWD | Ironwood |  | United States |  |
| ITH | Ithaca |  | United States |  |
| KIB | Ivanof Bay |  | United States | + |
| KPT | Jackpot |  | United States | + |
| HKS | Jackson |  | United States | + |
| JAN | Jackson |  | United States |  |
| MKL | Jackson |  | United States |  |
| JAC | Jackson Hole |  | United States |  |
| JXN | Jackson, MI |  | United States | + |
| MJQ | Jackson, MN |  | United States | + |
| CRG | Jacksonville |  | United States | + |
| JAX | Jacksonville |  | United States |  |
| NEN | Jacksonville |  | United States | + |
| NIP | Jacksonville |  | United States | + |
| NRB | Jacksonville |  | United States | + |
| VQQ | Jacksonville |  | United States | + |
| LRF | Jacksonville, AR |  | United States | + |
| IJX | Jacksonville, IL |  | United States | + |
| JKV | Jacksonville, TX |  | United States | + |
| AFN | Jaffrey |  | United States | + |
| JMS | Jamestown |  | United States |  |
| JHW | Jamestown, NY |  | United States | + |
| JVL | Janesville |  | United States | + |
| APT | Jasper, TN |  | United States | + |
| JAS | Jasper, TX |  | United States | + |
| EFW | Jefferson |  | United States | + |
| JEF | Jefferson City |  | United States | + |
| JDA | John Day |  | United States | + |
| JST | Johnstown |  | United States |  |
| JOT | Joliet |  | United States | + |
| HGT | Jolon |  | United States | + |
| JBR | Jonesboro |  | United States |  |
| JLN | Joplin |  | United States |  |
| JDN | Jordan, MT |  | United States | + |
| JCT | Junction |  | United States | + |
| JNU | Juneau |  | United States |  |
| UNU | Juneau, WI |  | United States | + |
| AIZ | Kaiser Lake Ozark |  | United States | + |
| KAE | Kake |  | United States |  |
| KKK | Kalakaket Creek |  | United States | + |
| AZO | Kalamazoo |  | United States |  |
| LUP | Kalaupapa |  | United States |  |
| FCA | Kalispell |  | United States |  |
| KLG | Kalskag |  | United States |  |
| KAL | Kaltag |  | United States |  |
| KNB | Kanab |  | United States | + |
| NGF | Kaneohe |  | United States | + |
| IKK | Kankakee |  | United States | + |
| MCI | Kansas City |  | United States |  |
| MKC | Kansas City |  | United States | + |
| JRF | Kapolei |  | United States |  |
| KYK | Karluk |  | United States |  |
| KKL | Karluk Lake |  | United States | + |
| KXA | Kasaan |  | United States |  |
| KUK | Kasigluk |  | United States |  |
| BKF | Katmai National Park |  | United States |  |
| MKK | Kaunakakai |  | United States |  |
| MVM | Kayenta |  | United States | + |
| EAR | Kearney |  | United States |  |
| EEN | Keene |  | United States | + |
| BKH | Kekaha |  | United States |  |
| KLS | Kelso |  | United States | + |
| EMM | Kemmerer |  | United States | + |
| DRF | Kenai |  | United States | + |
| ENA | Kenai |  | United States |  |
| KEH | Kenmore |  | United States |  |
| KNT | Kennett |  | United States | + |
| ENW | Kenosha |  | United States | + |
| KKT | Kentland |  | United States | + |
| EOK | Keokuk |  | United States | + |
| ERV | Kerrville |  | United States | + |
| KTN | Ketchikan |  | United States |  |
| WFB | Ketchikan |  | United States |  |
| OCA | Key Largo |  | United States | + |
| EYW | Key West |  | United States |  |
| NQX | Key West |  | United States | + |
| IAN | Kiana |  | United States |  |
| FFA | Kill Devil Hills |  | United States | + |
| ILE | Killeen |  | United States | + |
| KIC | King City |  | United States | + |
| KVC | King Cove |  | United States |  |
| AKN | King Salmon |  | United States |  |
| IGM | Kingman |  | United States | + |
| NQI | Kingsville |  | United States | + |
| ISO | Kinston |  | United States | + |
| KPN | Kipnuk |  | United States |  |
| IRK | Kirksville |  | United States |  |
| ISM | Kissimmee |  | United States | + |
| KKB | Kitoi Bay |  | United States |  |
| KVL | Kivalina |  | United States |  |
| LMT | Klamath Falls |  | United States | + |
| KLW | Klawock |  | United States |  |
| NLN | Kneeland |  | United States | + |
| SZL | Knob Noster |  | United States | + |
| TYS | Knoxville |  | United States |  |
| OBU | Kobuk |  | United States |  |
| ADQ | Kodiak |  | United States |  |
| KDK | Kodiak |  | United States | + |
| KNK | Kokhanok |  | United States |  |
| OKK | Kokomo |  | United States | + |
| KGK | Koliganek |  | United States |  |
| KOA | Kona |  | United States |  |
| KKH | Kongiganak |  | United States |  |
| OSX | Kosciusko |  | United States | + |
| KOT | Kotlik |  | United States |  |
| OTZ | Kotzebue |  | United States |  |
| KKA | Koyuk |  | United States |  |
| KYU | Koyukuk |  | United States |  |
| LKK | Kulik Lake |  | United States | + |
| UUK | Kuparuk |  | United States | + |
| KWT | Kwethluk |  | United States |  |
| KWK | Kwigillingok |  | United States |  |
| LSE | La Crosse |  | United States |  |
| LGD | La Grande, OR |  | United States | + |
| LPO | La Porte |  | United States | + |
| POC | La Verne |  | United States | + |
| LCI | Laconia |  | United States | + |
| LFT | Lafayette |  | United States |  |
| LGC | Lagrange |  | United States | + |
| JHM | Lahaina |  | United States |  |
| CWF | Lake Charles |  | United States | + |
| LCH | Lake Charles |  | United States |  |
| LCQ | Lake City |  | United States | + |
| XES | Lake Geneva |  | United States | + |
| HII | Lake Havasu City |  | United States |  |
| LKP | Lake Placid |  | United States | + |
| NEL | Lakehurst |  | United States | + |
| LAL | Lakeland |  | United States |  |
| CKE | Lakeport |  | United States | + |
| LKV | Lakeview |  | United States | + |
| LAA | Lamar |  | United States | + |
| LNY | Lanai City |  | United States |  |
| LNS | Lancaster |  | United States |  |
| WJF | Lancaster, CA |  | United States | + |
| LND | Lander |  | United States | + |
| LAN | Lansing |  | United States |  |
| LAR | Laramie |  | United States |  |
| LRD | Laredo |  | United States |  |
| KLN | Larsen Bay |  | United States |  |
| LRU | Las Cruces |  | United States |  |
| HSH | Las Vegas |  | United States | + |
| LAS | Las Vegas |  | United States |  |
| LSV | Las Vegas |  | United States | + |
| VGT | Las Vegas |  | United States | + |
| LVS | Las Vegas, NM |  | United States | + |
| LBE | Latrobe |  | United States |  |
| LUL | Laurel |  | United States | + |
| LWM | Lawrence |  | United States | + |
| LWC | Lawrence, KS |  | United States | + |
| LZU | Lawrenceville, GA |  | United States | + |
| LWV | Lawrenceville, IL |  | United States | + |
| OEA | Lawrenceville, IL |  | United States | + |
| LVL | Lawrenceville, VA |  | United States | + |
| LAW | Lawton |  | United States |  |
| ALZ | Lazy Bay |  | United States |  |
| LRJ | Le Mars |  | United States | + |
| LXV | Leadville |  | United States | + |
| LEB | Lebanon |  | United States |  |
| LEE | Leesburg |  | United States | + |
| LEM | Lemmon |  | United States | + |
| NLC | Lemoore |  | United States | + |
| KLL | Levelock |  | United States | + |
| LWB | Lewisburg |  | United States |  |
| LWS | Lewiston |  | United States |  |
| LWT | Lewistown |  | United States | + |
| LEX | Lexington |  | United States |  |
| LXN | Lexington, NE |  | United States | + |
| LBL | Liberal |  | United States |  |
| LIH | Lihue |  | United States |  |
| AOH | Lima, OH |  | United States | + |
| LVD | Lime Village |  | United States | + |
| LIZ | Limestone |  | United States | + |
| LIC | Limon, CO |  | United States | + |
| LNK | Lincoln |  | United States |  |
| LDJ | Linden |  | United States | + |
| LIT | Little Rock |  | United States |  |
| GCT | Littlefield |  | United States | + |
| LIV | Livengood |  | United States | + |
| LVK | Livermore |  | United States | + |
| LVM | Livingston |  | United States | + |
| LHV | Lock Haven |  | United States | + |
| LGU | Logan |  | United States | + |
| LPC | Lompoc |  | United States | + |
| VBG | Lompoc |  | United States | + |
| LOZ | London, KY |  | United States | + |
| LGB | Long Beach |  | United States |  |
| ISP | Long Island |  | United States |  |
| GGG | Longview |  | United States |  |
| LPS | Lopez |  | United States |  |
| LSB | Lordsburg |  | United States | + |
| WLR | Loring |  | United States | + |
| LAM | Los Alamos |  | United States | + |
| CCD | Los Angeles |  | United States | + |
| LAX | Los Angeles |  | United States |  |
| WHP | Los Angeles |  | United States | + |
| LSN | Los Banos |  | United States | + |
| LOW | Louisa |  | United States | + |
| LFN | Louisburg |  | United States | + |
| LOU | Louisville |  | United States | + |
| SDF | Louisville |  | United States |  |
| LMS | Louisville, MS |  | United States | + |
| FNL | Loveland |  | United States | + |
| LOL | Lovelock |  | United States | + |
| LBB | Lubbock |  | United States |  |
| REE | Lubbock |  | United States | + |
| LDM | Ludington |  | United States | + |
| LFK | Lufkin |  | United States | + |
| LBT | Lumberton |  | United States | + |
| LLY | Lumberton, NJ |  | United States | + |
| LSK | Lusk |  | United States | + |
| LYH | Lynchburg |  | United States |  |
| LLX | Lyndonville |  | United States | + |
| LYO | Lyons |  | United States | + |
| MCD | Mackinac Island |  | United States | + |
| MQB | Macomb |  | United States | + |
| MAC | Macon |  | United States | + |
| MCN | Macon |  | United States |  |
| MAE | Madera |  | United States | + |
| MSN | Madison |  | United States |  |
| MDN | Madison, IN |  | United States | + |
| DXE | Madison, MS |  | United States | + |
| XMD | Madison, SD |  | United States | + |
| MDJ | Madras |  | United States | + |
| AGO | Magnolia |  | United States | + |
| MLD | Malad City |  | United States | + |
| MAW | Malden |  | United States | + |
| MLK | Malta, MT |  | United States | + |
| MMH | Mammoth Lakes |  | United States |  |
| MNZ | Manassas |  | United States | + |
| MHT | Manchester |  | United States |  |
| TUH | Manchester, TN |  | United States | + |
| MHK | Manhattan |  | United States |  |
| MXA | Manila, AR |  | United States | + |
| MBL | Manistee |  | United States |  |
| ISQ | Manistique |  | United States | + |
| MTW | Manitowoc |  | United States | + |
| MKT | Mankato |  | United States | + |
| MLY | Manley Hot Springs |  | United States |  |
| KMO | Manokotak |  | United States |  |
| MFD | Mansfield |  | United States | + |
| MEO | Manteo |  | United States | + |
| NTJ | Manti |  | United States | + |
| JVI | Manville |  | United States | + |
| AVW | Marana |  | United States | + |
| MZJ | Marana |  | United States | + |
| MTH | Marathon, FL |  | United States | + |
| MYH | Marble Canyon |  | United States | + |
| MRK | Marco Island |  | United States | + |
| MRF | Marfa |  | United States | + |
| MGE | Marietta |  | United States | + |
| OAR | Marina |  | United States | + |
| MWA | Marion |  | United States |  |
| MZZ | Marion, IN |  | United States | + |
| MNN | Marion, OH |  | United States | + |
| RMY | Mariposa |  | United States | + |
| MMS | Marks |  | United States | + |
| MQT | Marquette |  | United States |  |
| MLL | Marshall |  | United States |  |
| MML | Marshall, MN |  | United States | + |
| MHL | Marshall, MO |  | United States | + |
| ASL | Marshall, TX |  | United States | + |
| MIW | Marshalltown |  | United States | + |
| MFI | Marshfield |  | United States | + |
| MVY | Martha's Vineyard |  | United States |  |
| MRB | Martinsburg |  | United States | + |
| BAB | Marysville |  | United States | + |
| MYV | Marysville |  | United States | + |
| MCW | Mason City |  | United States |  |
| MSS | Massena |  | United States |  |
| MGI | Matagorda Island |  | United States | + |
| MTO | Mattoon |  | United States | + |
| OGG | Maui |  | United States |  |
| MXE | Maxton |  | United States | + |
| MYK | May Creek |  | United States |  |
| MLC | McAlester |  | United States | + |
| MFE | McAllen |  | United States |  |
| MYL | McCall |  | United States |  |
| MXY | McCarthy |  | United States | + |
| MCB | McComb |  | United States | + |
| MCK | McCook |  | United States |  |
| MCG | McGrath |  | United States |  |
| DTX | McKinney |  | United States | + |
| RNC | McMinnville |  | United States | + |
| MPR | McPherson |  | United States | + |
| MQW | McRae |  | United States | + |
| MEJ | Meadville |  | United States | + |
| MFR | Medford |  | United States |  |
| MDF | Medford, WI |  | United States | + |
| MYU | Mekoryuk |  | United States |  |
| MLB | Melbourne |  | United States |  |
| MFV | Melfa |  | United States | + |
| MEM | Memphis |  | United States |  |
| UMZ | Mena |  | United States | + |
| MNM | Menominee |  | United States | + |
| MCE | Merced |  | United States |  |
| MER | Merced |  | United States | + |
| DRA | Mercury |  | United States | + |
| UCC | Mercury |  | United States | + |
| MEI | Meridian |  | United States |  |
| RRL | Merrill |  | United States | + |
| COI | Merritt Island |  | United States | + |
| WWT | Mertarvik |  | United States |  |
| MSC | Mesa |  | United States | + |
| MFH | Mesquite |  | United States | + |
| ANN | Metlakatla |  | United States | + |
| MTM | Metlakatla |  | United States |  |
| WMK | Meyers Chuck |  | United States | + |
| MIA | Miami |  | United States |  |
| MPB | Miami |  | United States | + |
| OPF | Miami |  | United States |  |
| TMB | Miami |  | United States | + |
| TNT | Miami |  | United States | + |
| MIO | Miami, OK |  | United States | + |
| MGC | Michigan City |  | United States |  |
| MDO | Middleton Island |  | United States | + |
| MWO | Middletown |  | United States | + |
| MAF | Midland |  | United States |  |
| MDD | Midland |  | United States | + |
| MLS | Miles City |  | United States | + |
| MLF | Milford |  | United States | + |
| MLJ | Milledgeville |  | United States | + |
| NQA | Millington |  | United States | + |
| MLT | Millinocket |  | United States | + |
| MIV | Millville |  | United States | + |
| NSE | Milton |  | United States | + |
| MKE | Milwaukee |  | United States |  |
| MWC | Milwaukee |  | United States | + |
| LMA | Minchumina |  | United States |  |
| MEV | Minden |  | United States | + |
| MWL | Mineral Wells |  | United States |  |
| FCM | Minneapolis |  | United States | + |
| MIC | Minneapolis |  | United States | + |
| MSP | Minneapolis |  | United States |  |
| MIB | Minot |  | United States | + |
| MOT | Minot |  | United States |  |
| MNT | Minto |  | United States |  |
| MSO | Missoula |  | United States |  |
| MHE | Mitchell, SD |  | United States | + |
| CNY | Moab |  | United States |  |
| MBY | Moberly |  | United States | + |
| BFM | Mobile |  | United States | + |
| MOB | Mobile |  | United States |  |
| MBG | Mobridge |  | United States | + |
| MOD | Modesto |  | United States | + |
| MHV | Mojave |  | United States | + |
| HDH | Mokuleia |  | United States |  |
| MLI | Moline |  | United States |  |
| MIF | Monahans |  | United States | + |
| MLU | Monroe |  | United States |  |
| MVC | Monroeville |  | United States | + |
| ROF | Montague |  | United States | + |
| SIY | Montague |  | United States | + |
| MTP | Montauk |  | United States |  |
| MRY | Monterey |  | United States |  |
| MVE | Montevideo, MN |  | United States | + |
| MGM | Montgomery |  | United States |  |
| MXF | Montgomery |  | United States | + |
| MGJ | Montgomery, NY |  | United States | + |
| MXO | Monticello, IA |  | United States | + |
| MSV | Monticello, NY |  | United States | + |
| MXC | Monticello, UT |  | United States | + |
| MTJ | Montrose |  | United States |  |
| GMV | Monument Valley |  | United States | + |
| MRN | Morganton |  | United States | + |
| MGW | Morgantown |  | United States |  |
| MPJ | Morrilton |  | United States | + |
| MOX | Morris |  | United States | + |
| MMU | Morristown |  | United States | + |
| MOR | Morristown, TN |  | United States | + |
| MVL | Morrisville |  | United States | + |
| KMY | Moser Bay |  | United States |  |
| MWH | Moses Lake |  | United States | + |
| CWA | Mosinee |  | United States |  |
| MGR | Moultrie |  | United States | + |
| MUL | Moultrie |  | United States | + |
| MTC | Mount Clemens |  | United States | + |
| MPZ | Mount Pleasant, IA |  | United States | + |
| MOP | Mount Pleasant, MI |  | United States | + |
| MPS | Mount Pleasant, TX |  | United States | + |
| MPO | Mount Pocono |  | United States | + |
| MVN | Mount Vernon |  | United States | + |
| WMH | Mountain Home, AR |  | United States | + |
| MUO | Mountain Home, ID |  | United States | + |
| NUQ | Mountain View |  | United States | + |
| MOU | Mountain Village |  | United States |  |
| MHN | Mullen |  | United States | + |
| MIE | Muncie |  | United States | + |
| CEY | Murray |  | United States | + |
| RBK | Murrieta |  | United States | + |
| MUT | Muscatine |  | United States | + |
| MSL | Muscle Shoals |  | United States |  |
| MKG | Muskegon |  | United States |  |
| MKO | Muskogee |  | United States | + |
| MYR | Myrtle Beach |  | United States |  |
| OCH | Nacogdoches |  | United States | + |
| NNK | Naknek |  | United States | + |
| ACK | Nantucket |  | United States |  |
| KEB | Nanwalek |  | United States |  |
| APC | Napa |  | United States | + |
| WNA | Napakiak |  | United States |  |
| PKA | Napaskiak |  | United States |  |
| APF | Naples |  | United States | + |
| ASH | Nashua |  | United States | + |
| BNA | Nashville |  | United States |  |
| HEZ | Natchez |  | United States | + |
| EED | Needles |  | United States | + |
| NLG | Nelson Lagoon |  | United States |  |
| ENN | Nenana |  | United States | + |
| EOS | Neosho |  | United States | + |
| NPH | Nephi |  | United States | + |
| NVD | Nevada, MO |  | United States | + |
| EWB | New Bedford |  | United States |  |
| EWN | New Bern |  | United States |  |
| JCI | New Century |  | United States | + |
| HVN | New Haven |  | United States |  |
| ARA | New Iberia |  | United States | + |
| MSY | New Orleans | La Nouvelle-Orléans | United States |  |
| NBG | New Orleans | La Nouvelle-Orléans | United States | + |
| NEW | New Orleans | La Nouvelle-Orléans | United States | + |
| PHD | New Philadelphia |  | United States | + |
| RNH | New Richmond |  | United States | + |
| KNW | New Stuyahok |  | United States |  |
| ULM | New Ulm |  | United States | + |
| JRA | New York |  | United States |  |
| JRB | New York |  | United States | + |
| NYS | New York |  | United States |  |
| TSS | New York |  | United States |  |
| JFK | New York · Kennedy |  | United States |  |
| LGA | New York · LaGuardia |  | United States |  |
| EWR | Newark |  | United States |  |
| SWF | Newburgh |  | United States |  |
| ECS | Newcastle, WY |  | United States | + |
| NPT | Newport |  | United States |  |
| FAF | Newport News |  | United States | + |
| PHF | Newport News |  | United States |  |
| NWH | Newport, NH |  | United States | + |
| ONP | Newport, OR |  | United States | + |
| EFK | Newport, VT |  | United States | + |
| TNU | Newton, IA |  | United States | + |
| EWK | Newton, KS |  | United States | + |
| IAG | Niagara Falls |  | United States |  |
| NME | Nightmute |  | United States |  |
| NIB | Nikolai |  | United States |  |
| IKO | Nikolski |  | United States |  |
| NLE | Niles |  | United States | + |
| NIN | Ninilchik |  | United States | + |
| WTK | Noatak |  | United States |  |
| OLS | Nogales, AZ |  | United States | + |
| OME | Nome |  | United States |  |
| NNL | Nondalton |  | United States | + |
| ORV | Noorvik |  | United States |  |
| NGU | Norfolk |  | United States | + |
| ORF | Norfolk |  | United States |  |
| OFK | Norfolk, NE |  | United States | + |
| OUN | Norman |  | United States | + |
| OWK | Norridgewock |  | United States | + |
| OTH | North Bend |  | United States |  |
| NCO | North Kingstown |  | United States | + |
| CRE | North Myrtle Beach |  | United States | + |
| LBF | North Platte |  | United States |  |
| VSF | North Springfield |  | United States | + |
| IKB | North Wilkesboro |  | United States | + |
| ORT | Northway |  | United States |  |
| OIC | Norwich, NY |  | United States | + |
| OWD | Norwood |  | United States | + |
| NOT | Novato |  | United States | + |
| NUI | Nuiqsut |  | United States |  |
| NUL | Nulato |  | United States |  |
| SXP | Nunam Iqua |  | United States |  |
| NUP | Nunapitchuk |  | United States |  |
| ZNC | Nyac |  | United States | + |
| ONL | O'Neill |  | United States | + |
| NUW | Oak Harbor |  | United States | + |
| ODW | Oak Harbor |  | United States | + |
| ODC | Oakdale |  | United States | + |
| OAK | Oakland |  | United States |  |
| OTN | Oaktown |  | United States | + |
| OCF | Ocala |  | United States | + |
| OCE | Ocean City |  | United States |  |
| OCN | Oceanside |  | United States | + |
| ODT | Odessa |  | United States | + |
| OGA | Ogallala |  | United States | + |
| HIF | Ogden |  | United States | + |
| OGD | Ogden |  | United States |  |
| OGS | Ogdensburg |  | United States |  |
| OBE | Okeechobee |  | United States | + |
| OKC | Oklahoma City |  | United States |  |
| PWA | Oklahoma City |  | United States | + |
| TIK | Oklahoma City |  | United States | + |
| OKM | Okmulgee |  | United States | + |
| RTL | Okoboji |  | United States | + |
| OJC | Olathe |  | United States | + |
| OLH | Old Harbor |  | United States |  |
| OLD | Old Town |  | United States | + |
| OLE | Olean |  | United States | + |
| KOY | Olga Bay |  | United States |  |
| OLV | Olive Branch |  | United States | + |
| ONY | Olney |  | United States | + |
| OLY | Olney-Noble |  | United States | + |
| OLM | Olympia |  | United States |  |
| MIQ | Omaha |  | United States | + |
| OFF | Omaha |  | United States | + |
| OMA | Omaha |  | United States |  |
| OMK | Omak |  | United States | + |
| ONH | Oneonta |  | United States | + |
| ONT | Ontario |  | United States |  |
| ONO | Ontario, OR |  | United States | + |
| OPL | Opelousas |  | United States | + |
| SNA | Orange County |  | United States |  |
| OGB | Orangeburg |  | United States | + |
| MCO | Orlando |  | United States |  |
| ORL | Orlando |  | United States | + |
| SFB | Orlando |  | United States |  |
| OVE | Oroville |  | United States | + |
| OSB | Osage Beach |  | United States | + |
| OEO | Osceola |  | United States | + |
| OSC | Oscoda |  | United States | + |
| OSH | Oshkosh |  | United States | + |
| OKS | Oshkosh, NE |  | United States | + |
| OTM | Ottumwa |  | United States | + |
| KOZ | Ouzinkie |  | United States |  |
| OWA | Owatonna |  | United States | + |
| OWB | Owensboro |  | United States |  |
| OXC | Oxford, CT |  | United States | + |
| UOX | Oxford, MS |  | United States | + |
| OXD | Oxford, OH |  | United States | + |
| OXR | Oxnard |  | United States | + |
| HEY | Ozark |  | United States | + |
| LOR | Ozark |  | United States | + |
| OZA | Ozona |  | United States | + |
| PFC | Pacific City |  | United States | + |
| PAH | Paducah |  | United States |  |
| PGA | Page |  | United States |  |
| PGO | Pagosa Springs |  | United States | + |
| PHK | Pahokee |  | United States | + |
| PSX | Palacios, TX |  | United States | + |
| PSN | Palestine, TX |  | United States | + |
| PSP | Palm Springs |  | United States |  |
| PMD | Palmdale |  | United States | + |
| PAQ | Palmer |  | United States | + |
| PAO | Palo Alto |  | United States | + |
| PPA | Pampa |  | United States | + |
| ECP | Panama City Beach |  | United States |  |
| PAM | Panama City, FL |  | United States | + |
| PNU | Panguitch |  | United States | + |
| WPO | Paonia |  | United States | + |
| PYS | Paradise |  | United States | + |
| PGR | Paragould |  | United States | + |
| PHT | Paris, TN |  | United States | + |
| PRX | Paris, TX |  | United States | + |
| PKF | Park Falls |  | United States | + |
| PKD | Park Rapids |  | United States | + |
| PKB | Parkersburg |  | United States |  |
| PPF | Parsons |  | United States | + |
| PGL | Pascagoula |  | United States | + |
| PRB | Paso Robles |  | United States | + |
| PTN | Patterson |  | United States | + |
| NHK | Patuxent River |  | United States | + |
| SFZ | Pawtucket |  | United States | + |
| PJB | Payson |  | United States | + |
| PGS | Peach Springs |  | United States | + |
| PEQ | Pecos |  | United States | + |
| PDB | Pedro Bay |  | United States |  |
| PEC | Pelican |  | United States |  |
| PLR | Pell City |  | United States | + |
| PLN | Pellston |  | United States |  |
| PMB | Pembina |  | United States | + |
| PDT | Pendleton |  | United States |  |
| CNE | Penrose |  | United States | + |
| NPA | Pensacola |  | United States | + |
| PNS | Pensacola |  | United States |  |
| PIA | Peoria |  | United States |  |
| FPY | Perry, FL |  | United States | + |
| PRO | Perry, IA |  | United States | + |
| PYL | Perry Island |  | United States | + |
| KPV | Perryville |  | United States |  |
| VYS | Peru, IL |  | United States | + |
| GUS | Peru, IN |  | United States | + |
| PSG | Petersburg |  | United States |  |
| PTB | Petersburg, VA |  | United States | + |
| PGC | Petersburg, WV |  | United States | + |
| BBX | Philadelphia | Philadelphie | United States | + |
| PHL | Philadelphia | Philadelphie | United States |  |
| PNE | Philadelphia | Philadelphie | United States | + |
| PSQ | Philadelphia | Philadelphie | United States | + |
| PHP | Philip |  | United States | + |
| PSB | Philipsburg |  | United States | + |
| AZA | Phoenix |  | United States |  |
| DVT | Phoenix |  | United States | + |
| PHX | Phoenix |  | United States |  |
| LQK | Pickens |  | United States | + |
| PIR | Pierre |  | United States |  |
| PVL | Pikeville |  | United States | + |
| PIP | Pilot Point |  | United States |  |
| UGB | Pilot Point |  | United States | + |
| PQS | Pilot Station |  | United States |  |
| PBF | Pine Bluff |  | United States | + |
| PIM | Pine Mountain |  | United States | + |
| XPR | Pine Ridge |  | United States | + |
| PWY | Pinedale |  | United States | + |
| PTS | Pittsburg |  | United States | + |
| AGC | Pittsburgh |  | United States | + |
| PIT | Pittsburgh |  | United States |  |
| PSF | Pittsfield |  | United States | + |
| PVF | Placerville |  | United States | + |
| PVW | Plainview |  | United States | + |
| PTU | Platinum |  | United States |  |
| PBG | Plattsburgh |  | United States |  |
| PWD | Plentywood |  | United States | + |
| PLY | Plymouth, IN |  | United States | + |
| PYM | Plymouth, MA |  | United States | + |
| POH | Pocahontas |  | United States | + |
| PIH | Pocatello |  | United States |  |
| KPB | Point Baker |  | United States |  |
| PHO | Point Hope |  | United States |  |
| PIZ | Point Lay |  | United States |  |
| LNI | Point Lonely |  | United States | + |
| NTD | Point Mugu |  | United States | + |
| PXL | Polacca |  | United States | + |
| PPM | Pompano Beach |  | United States | + |
| PNC | Ponca City |  | United States | + |
| PTK | Pontiac |  | United States | + |
| POF | Poplar Bluff |  | United States | + |
| PCU | Poplarville |  | United States | + |
| PTD | Port Alexander |  | United States |  |
| PTC | Port Alice |  | United States | + |
| PTA | Port Alsworth |  | United States |  |
| CLM | Port Angeles |  | United States | + |
| KPY | Port Bailey |  | United States |  |
| KPC | Port Clarence |  | United States | + |
| PGM | Port Graham |  | United States |  |
| PTH | Port Heiden |  | United States |  |
| PHN | Port Huron |  | United States | + |
| ORI | Port Lions |  | United States |  |
| PML | Port Moller |  | United States | + |
| PPV | Port Protection |  | United States |  |
| TWD | Port Townsend |  | United States | + |
| PWR | Port Walter |  | United States | + |
| KPR | Port Williams |  | United States |  |
| PCA | Portage Creek |  | United States | + |
| PTV | Porterville |  | United States | + |
| HIO | Portland |  | United States | + |
| PDX | Portland |  | United States |  |
| PWM | Portland |  | United States |  |
| TTD | Portland |  | United States | + |
| PSM | Portsmouth |  | United States |  |
| PMH | Portsmouth, OH |  | United States | + |
| RKR | Poteau |  | United States | + |
| PTW | Pottstown |  | United States | + |
| POU | Poughkeepsie |  | United States | + |
| PUL | Poulsbo |  | United States | + |
| POY | Powell |  | United States | + |
| PCD | Prairie du Chien |  | United States | + |
| PTT | Pratt |  | United States | + |
| PRW | Prentice |  | United States | + |
| PRC | Prescott |  | United States |  |
| PQI | Presque Isle |  | United States |  |
| PUC | Price |  | United States | + |
| PNN | Princeton, ME |  | United States | + |
| PCT | Princeton, NJ |  | United States | + |
| PRZ | Prineville |  | United States | + |
| PPC | Prospect Creek |  | United States | + |
| PVD | Providence |  | United States |  |
| PVC | Provincetown |  | United States |  |
| PVU | Provo |  | United States |  |
| PUB | Pueblo |  | United States |  |
| PUW | Pullman |  | United States |  |
| PGD | Punta Gorda |  | United States |  |
| UKT | Quakertown |  | United States | + |
| NYG | Quantico |  | United States | + |
| UIL | Quillayute |  | United States | + |
| UIN | Quincy |  | United States |  |
| GNF | Quincy, CA |  | United States | + |
| KWN | Quinhagak |  | United States |  |
| RAC | Racine |  | United States | + |
| RDU | Raleigh |  | United States |  |
| RMP | Rampart |  | United States |  |
| RGR | Ranger |  | United States | + |
| RAP | Rapid City |  | United States |  |
| RCA | Rapid City |  | United States | + |
| RTN | Raton |  | United States | + |
| RWL | Rawlins |  | United States | + |
| RDG | Reading |  | United States | + |
| RBL | Red Bluff |  | United States | + |
| RDV | Red Devil |  | United States |  |
| RDB | Red Dog |  | United States | + |
| BZF | Redding |  | United States | + |
| RDD | Redding |  | United States |  |
| RDM | Redmond |  | United States |  |
| RWF | Redwood Falls |  | United States | + |
| RED | Reedsville |  | United States | + |
| RFG | Refugio |  | United States | + |
| RNO | Reno |  | United States |  |
| RNZ | Rensselaer |  | United States | + |
| RNT | Renton |  | United States | + |
| RXE | Rexburg |  | United States | + |
| RHI | Rhinelander |  | United States |  |
| RIE | Rice Lake |  | United States | + |
| RIF | Richfield |  | United States | + |
| RLD | Richland |  | United States | + |
| OAJ | Richlands |  | United States |  |
| RIC | Richmond |  | United States |  |
| RID | Richmond, IN |  | United States | + |
| RIL | Rifle |  | United States | + |
| RAL | Riverside |  | United States | + |
| RIR | Riverside |  | United States | + |
| RIV | Riverside |  | United States | + |
| RIW | Riverton |  | United States |  |
| ROA | Roanoke |  | United States |  |
| RCE | Roche Harbor |  | United States |  |
| ROC | Rochester |  | United States |  |
| RST | Rochester |  | United States |  |
| RCR | Rochester, IN |  | United States | + |
| SQI | Rock Falls |  | United States | + |
| RKH | Rock Hill |  | United States | + |
| RKS | Rock Springs |  | United States |  |
| RCK | Rockdale |  | United States | + |
| RFD | Rockford |  | United States |  |
| RKD | Rockland |  | United States |  |
| RKP | Rockport |  | United States | + |
| RKW | Rockwood |  | United States | + |
| RWI | Rocky Mount |  | United States | + |
| ROG | Rogers |  | United States | + |
| RLA | Rolla |  | United States | + |
| RFK | Rolling Fork |  | United States | + |
| RMG | Rome, GA |  | United States | + |
| RME | Rome, NY |  | United States | + |
| REO | Rome, OR |  | United States | + |
| ROL | Roosevelt |  | United States | + |
| RSJ | Rosario |  | United States |  |
| ROX | Roseau |  | United States | + |
| RBG | Roseburg |  | United States | + |
| ROW | Roswell |  | United States |  |
| RPX | Roundup |  | United States | + |
| RSX | Rouses Point |  | United States | + |
| RBY | Ruby |  | United States |  |
| RUI | Ruidoso |  | United States | + |
| RSL | Russell |  | United States | + |
| RSH | Russian Mission |  | United States |  |
| RSN | Ruston |  | United States | + |
| RUT | Rutland |  | United States |  |
| MCC | Sacramento |  | United States | + |
| MHR | Sacramento |  | United States | + |
| SAC | Sacramento |  | United States | + |
| SMF | Sacramento |  | United States |  |
| SAD | Safford |  | United States | + |
| MBS | Saginaw |  | United States |  |
| SGW | Saginaw Bay |  | United States | + |
| STC | Saint Cloud |  | United States |  |
| STP | Saint Paul |  | United States | + |
| SLE | Salem |  | United States |  |
| SLO | Salem, IL |  | United States | + |
| SLT | Salida |  | United States | + |
| SLN | Salina |  | United States |  |
| SBO | Salina, UT |  | United States | + |
| SNS | Salinas, CA |  | United States | + |
| SBY | Salisbury |  | United States |  |
| SRW | Salisbury, NC |  | United States | + |
| SMN | Salmon |  | United States |  |
| SLC | Salt Lake City |  | United States |  |
| SAS | Salton City |  | United States | + |
| SJT | San Angelo |  | United States |  |
| MDA | San Antonio |  | United States | + |
| SAT | San Antonio |  | United States |  |
| SKF | San Antonio |  | United States | + |
| SSF | San Antonio |  | United States | + |
| SBD | San Bernardino |  | United States |  |
| SQL | San Carlos |  | United States |  |
| MYF | San Diego |  | United States | + |
| NKX | San Diego |  | United States | + |
| NZY | San Diego |  | United States | + |
| SAN | San Diego |  | United States |  |
| SDM | San Diego |  | United States | + |
| SEE | San Diego |  | United States | + |
| SFO | San Francisco |  | United States |  |
| RHV | San Jose |  | United States | + |
| SJC | San Jose |  | United States |  |
| UGI | San Juan |  | United States |  |
| SBP | San Luis Obispo |  | United States |  |
| SPQ | San Pedro, CA |  | United States | + |
| SDP | Sand Point |  | United States |  |
| SFM | Sanford |  | United States | + |
| SBA | Santa Barbara |  | United States |  |
| SZN | Santa Cruz Island |  | United States | + |
| SAF | Santa Fe |  | United States |  |
| SMX | Santa Maria |  | United States |  |
| SMO | Santa Monica |  | United States | + |
| SZP | Santa Paula |  | United States | + |
| STS | Santa Rosa |  | United States |  |
| SQA | Santa Ynez |  | United States | + |
| SLK | Saranac Lake |  | United States |  |
| SRQ | Sarasota |  | United States |  |
| SAA | Saratoga |  | United States | + |
| CIU | Sault Ste. Marie MI |  | United States |  |
| SAV | Savannah |  | United States |  |
| SVN | Savannah |  | United States | + |
| SVA | Savoonga |  | United States |  |
| SCM | Scammon Bay |  | United States |  |
| SCH | Schenectady |  | United States | + |
| BFF | Scottsbluff |  | United States |  |
| SCF | Scottsdale |  | United States | + |
| SCB | Scribner |  | United States | + |
| SYB | Seal Bay |  | United States |  |
| SRC | Searcy |  | United States | + |
| LKE | Seattle |  | United States |  |
| BFI | Seattle · Boeing Field |  | United States |  |
| SEA | Seattle · Sea-Tac |  | United States |  |
| SEF | Sebring |  | United States | + |
| DMO | Sedalia |  | United States | + |
| SDX | Sedona |  | United States | + |
| WLK | Selawik |  | United States |  |
| SOV | Seldovia |  | United States |  |
| SEG | Selinsgrove |  | United States | + |
| SEM | Selma |  | United States | + |
| SQV | Sequim |  | United States | + |
| GKT | Sevierville |  | United States | + |
| UOS | Sewanee |  | United States | + |
| SWD | Seward |  | United States | + |
| SER | Seymour |  | United States | + |
| MIT | Shafter |  | United States | + |
| SHX | Shageluk |  | United States | + |
| SKK | Shaktoolik |  | United States |  |
| SNL | Shawnee |  | United States | + |
| SBM | Sheboygan |  | United States | + |
| SMU | Sheep Mountain |  | United States | + |
| SBX | Shelby |  | United States | + |
| SYI | Shelbyville |  | United States | + |
| SHN | Shelton |  | United States | + |
| SYA | Shemya |  | United States | + |
| SHR | Sheridan |  | United States |  |
| WSH | Shirley |  | United States | + |
| SHH | Shishmaref |  | United States |  |
| SOW | Show Low |  | United States |  |
| DTN | Shreveport |  | United States | + |
| SHV | Shreveport |  | United States |  |
| SHG | Shungnak |  | United States |  |
| SDY | Sidney |  | United States |  |
| SNY | Sidney, NE |  | United States | + |
| SXY | Sidney, NY |  | United States | + |
| FHU | Sierra Vista |  | United States | + |
| SIK | Sikeston |  | United States | + |
| SLG | Siloam Springs |  | United States | + |
| SVC | Silver City |  | United States |  |
| SUX | Sioux City |  | United States |  |
| FSD | Sioux Falls |  | United States |  |
| SIT | Sitka |  | United States |  |
| SGY | Skagway |  | United States |  |
| SKW | Skwentna |  | United States | + |
| NSL | Slayton |  | United States | + |
| SLQ | Sleetmute |  | United States |  |
| MQY | Smyrna |  | United States | + |
| SNK | Snyder |  | United States | + |
| ONM | Socorro |  | United States | + |
| SXQ | Soldotna |  | United States | + |
| SOL | Solomon |  | United States | + |
| SME | Somerset |  | United States | + |
| SBN | South Bend |  | United States |  |
| TVL | South Lake Tahoe |  | United States | + |
| WSN | South Naknek |  | United States |  |
| HTW | South Point |  | United States | + |
| SVW | Sparrevohn |  | United States | + |
| SAR | Sparta, IL |  | United States | + |
| CMY | Sparta, WI |  | United States | + |
| SPA | Spartanburg |  | United States | + |
| SPF | Spearfish |  | United States | + |
| SPW | Spencer |  | United States | + |
| GEG | Spokane |  | United States |  |
| SFF | Spokane |  | United States | + |
| SKA | Spokane |  | United States | + |
| LNR | Spring Green |  | United States | + |
| SPZ | Springdale |  | United States | + |
| SGF | Springfield |  | United States |  |
| SPI | Springfield |  | United States |  |
| SGH | Springfield, OH |  | United States | + |
| UST | St Augustine |  | United States |  |
| SGU | St George |  | United States |  |
| STG | St George |  | United States |  |
| SJN | St Johns, AZ |  | United States | + |
| STJ | St Joseph |  | United States | + |
| ALN | St Louis |  | United States | + |
| CPS | St Louis |  | United States | + |
| STL | St Louis |  | United States |  |
| SUS | St Louis |  | United States | + |
| KSM | St Mary's |  | United States |  |
| STQ | St Marys, PA |  | United States | + |
| SMK | St Michael |  | United States |  |
| SNP | St Paul Island |  | United States |  |
| PIE | St Pete |  | United States |  |
| SPG | St Petersburg, FL |  | United States | + |
| SSI | St Simons Island |  | United States | + |
| SCE | State College |  | United States |  |
| TBR | Statesboro |  | United States | + |
| SVH | Statesville |  | United States | + |
| WSB | Steamboat Bay |  | United States | + |
| SBS | Steamboat Springs |  | United States | + |
| WBB | Stebbins |  | United States |  |
| SEP | Stephenville |  | United States | + |
| STK | Sterling |  | United States | + |
| STE | Stevens Point |  | United States | + |
| SVS | Stevens Village |  | United States |  |
| SWO | Stillwater |  | United States |  |
| SCK | Stockton |  | United States |  |
| JCY | Stonewall |  | United States | + |
| SRV | Stony River |  | United States |  |
| SLB | Storm Lake |  | United States | + |
| MMN | Stow |  | United States | + |
| SUD | Stroud |  | United States | + |
| SUA | Stuart |  | United States | + |
| SUE | Sturgeon Bay |  | United States | + |
| IRS | Sturgis |  | United States | + |
| SGT | Stuttgart, AR |  | United States | + |
| SGR | Sugar Land |  | United States | + |
| SIV | Sullivan |  | United States | + |
| SLR | Sulphur Springs |  | United States | + |
| SSC | Sumter |  | United States | + |
| SUM | Sumter |  | United States | + |
| SUN | Sun Valley |  | United States |  |
| SUO | Sunriver |  | United States | + |
| HAE | Supai Village |  | United States | + |
| SUW | Superior |  | United States | + |
| SVE | Susanville |  | United States | + |
| SWW | Sweetwater |  | United States | + |
| SYV | Sylvester |  | United States | + |
| SYR | Syracuse |  | United States |  |
| TCM | Tacoma |  | United States | + |
| TIW | Tacoma |  | United States |  |
| TCT | Takotna |  | United States |  |
| TLJ | Takotna |  | United States | + |
| TKL | Taku |  | United States | + |
| TKA | Talkeetna |  | United States | + |
| ASN | Talladega |  | United States | + |
| TLH | Tallahassee |  | United States |  |
| KYO | Tampa |  | United States | + |
| MCF | Tampa |  | United States | + |
| TPA | Tampa |  | United States |  |
| TPF | Tampa |  | United States | + |
| TSG | Tanacross |  | United States | + |
| TAL | Tanana |  | United States |  |
| TSM | Taos |  | United States |  |
| TEK | Tatitlek |  | United States |  |
| TWE | Taylor, AK |  | United States | + |
| TYZ | Taylor, AZ |  | United States | + |
| TSP | Tehachapi |  | United States | + |
| TLF | Telida |  | United States | + |
| TLA | Teller |  | United States |  |
| TEX | Telluride |  | United States |  |
| TPL | Temple |  | United States | + |
| TKE | Tenakee Springs |  | United States |  |
| HUF | Terre Haute |  | United States | + |
| TRL | Terrell |  | United States | + |
| TEB | Teterboro |  | United States |  |
| TEH | Tetlin |  | United States | + |
| TXK | Texarkana |  | United States |  |
| DLS | The Dalles |  | United States | + |
| TRM | Thermal |  | United States | + |
| THP | Thermopolis |  | United States | + |
| TVF | Thief River Falls |  | United States |  |
| TVI | Thomasville, GA |  | United States | + |
| THV | Thomasville, PA |  | United States | + |
| THM | Thompson Falls |  | United States | + |
| KTB | Thorne Bay |  | United States |  |
| HAI | Three Rivers |  | United States | + |
| TMA | Tifton |  | United States | + |
| KTH | Tikchik |  | United States | + |
| OTK | Tillamook |  | United States | + |
| TNC | Tin City |  | United States |  |
| VEX | Tioga |  | United States | + |
| TIX | Titusville |  | United States | + |
| TOC | Toccoa |  | United States | + |
| TOG | Togiak Village |  | United States |  |
| TKJ | Tok |  | United States |  |
| TKI | Tokeen |  | United States | + |
| OOK | Toksook Bay |  | United States |  |
| TDZ | Toledo |  | United States | + |
| TOL | Toledo |  | United States |  |
| TDO | Toledo, WA |  | United States | + |
| MJX | Toms River |  | United States | + |
| TPH | Tonopah |  | United States | + |
| XSD | Tonopah |  | United States | + |
| FOE | Topeka |  | United States | + |
| TOP | Topeka |  | United States | + |
| TOA | Torrance |  | United States | + |
| TOR | Torrington |  | United States | + |
| TVC | Traverse City |  | United States |  |
| TTN | Trenton |  | United States |  |
| TRX | Trenton, MO |  | United States | + |
| PSC | Tri-Cities |  | United States |  |
| TRI | Tri-Cities |  | United States |  |
| TAD | Trinidad, CO |  | United States | + |
| TRH | Trona |  | United States | + |
| TOI | Troy |  | United States | + |
| TKF | Truckee |  | United States |  |
| TCS | Truth or Consequences |  | United States | + |
| TBC | Tuba City |  | United States | + |
| DMA | Tucson |  | United States | + |
| TUS | Tucson |  | United States |  |
| TCC | Tucumcari |  | United States | + |
| TLR | Tulare |  | United States | + |
| THA | Tullahoma |  | United States | + |
| RVS | Tulsa |  | United States | + |
| TUL | Tulsa |  | United States |  |
| TLT | Tuluksak |  | United States |  |
| UTM | Tunica |  | United States | + |
| WTL | Tuntutuliak |  | United States |  |
| TNK | Tununak |  | United States |  |
| TUP | Tupelo |  | United States |  |
| TCL | Tuscaloosa |  | United States | + |
| NKI | Tuxekan Island |  | United States |  |
| TNP | Twentynine Palms |  | United States | + |
| TWF | Twin Falls |  | United States |  |
| TWA | Twin Hills |  | United States |  |
| TWH | Two Harbors |  | United States | + |
| TYR | Tyler |  | United States |  |
| TYE | Tyonek |  | United States | + |
| UGS | Ugashik |  | United States | + |
| UKI | Ukiah |  | United States | + |
| UMT | Umiat |  | United States | + |
| UNK | Unalakleet |  | United States |  |
| DUT | Unalaska |  | United States |  |
| USC | Union |  | United States | + |
| UCY | Union City |  | United States | + |
| RND | Universal City |  | United States | + |
| CCB | Upland |  | United States | + |
| UTO | Utopia Creek |  | United States |  |
| BRW | Utqiaġvik |  | United States |  |
| UVA | Uvalde |  | United States | + |
| VDZ | Valdez |  | United States |  |
| VAD | Valdosta |  | United States | + |
| VLD | Valdosta |  | United States |  |
| VTN | Valentine |  | United States | + |
| VPZ | Valparaiso |  | United States | + |
| VHN | Van Horn |  | United States | + |
| VNY | Van Nuys |  | United States | + |
| VLA | Vandalia |  | United States | + |
| VEE | Venetie |  | United States |  |
| VNC | Venice, FL |  | United States | + |
| VEL | Vernal |  | United States |  |
| WIB | Vernon, TX |  | United States | + |
| VRB | Vero Beach |  | United States |  |
| VRS | Versailles |  | United States | + |
| VIH | Vichy |  | United States | + |
| VKS | Vicksburg |  | United States | + |
| VCT | Victoria |  | United States |  |
| VCV | Victorville |  | United States | + |
| VDI | Vidalia |  | United States | + |
| NTU | Virginia Beach |  | United States | + |
| VIS | Visalia |  | United States | + |
| ACT | Waco |  | United States |  |
| CNW | Waco |  | United States | + |
| HHI | Wahiawa |  | United States | + |
| WAH | Wahpeton |  | United States | + |
| WKL | Waikoloa Village |  | United States | + |
| BSF | Waimea |  | United States | + |
| MUE | Waimea |  | United States |  |
| AIN | Wainwright |  | United States |  |
| WAA | Wales |  | United States |  |
| ALW | Walla Walla |  | United States |  |
| WAL | Wallops Island |  | United States | + |
| ARG | Walnut Ridge |  | United States | + |
| RBW | Walterboro |  | United States | + |
| AXV | Wapakoneta |  | United States | + |
| UWA | Ware |  | United States | + |
| WRB | Warner Robins |  | United States | + |
| RRT | Warroad |  | United States | + |
| JPN | Washington |  | United States | + |
| IAD | Washington · Dulles |  | United States |  |
| OCW | Washington, NC |  | United States | + |
| WSG | Washington, PA |  | United States | + |
| DCA | Washington · Reagan National |  | United States |  |
| WWA | Wasilla |  | United States | + |
| KWF | Waterfall |  | United States | + |
| ALO | Waterloo |  | United States |  |
| ART | Watertown |  | United States |  |
| ATY | Watertown |  | United States |  |
| WVL | Waterville |  | United States | + |
| WVI | Watsonville |  | United States | + |
| UGN | Waukegan |  | United States | + |
| UES | Waukesha |  | United States | + |
| UKN | Waukon |  | United States | + |
| AUW | Wausau |  | United States | + |
| AYS | Waycross |  | United States | + |
| WAY | Waynesburg |  | United States | + |
| WEA | Weatherford |  | United States | + |
| EBS | Webster City |  | United States | + |
| EPG | Weeping Water |  | United States | + |
| LWL | Wells |  | United States | + |
| ELZ | Wellsville |  | United States | + |
| EAT | Wenatchee |  | United States |  |
| ENV | Wendover |  | United States | + |
| ETB | West Bend |  | United States | + |
| WBK | West Branch |  | United States | + |
| DPA | West Chicago |  | United States | + |
| HEE | West Helena |  | United States | + |
| LAF | West Lafayette |  | United States |  |
| AWM | West Memphis |  | United States | + |
| DJT | West Palm Beach |  | United States |  |
| LNA | West Palm Beach |  | United States | + |
| PBI | West Palm Beach |  | United States |  |
| KWP | West Point |  | United States |  |
| WSX | West Sound |  | United States |  |
| WYS | West Yellowstone |  | United States |  |
| WST | Westerly |  | United States |  |
| BAF | Westfield |  | United States | + |
| FOK | Westhampton Beach |  | United States | + |
| SHD | Weyers Cave |  | United States |  |
| WWP | Whale Pass |  | United States |  |
| WHT | Wharton |  | United States | + |
| EAN | Wheatland |  | United States | + |
| HLG | Wheeling |  | United States | + |
| WMO | White Mountain |  | United States |  |
| HPN | White Plains |  | United States |  |
| HIE | Whitefield |  | United States | + |
| WTR | Whiteriver |  | United States | + |
| BEC | Wichita |  | United States | + |
| CEA | Wichita |  | United States | + |
| IAB | Wichita |  | United States | + |
| ICT | Wichita |  | United States |  |
| KIP | Wichita Falls |  | United States | + |
| SPS | Wichita Falls |  | United States |  |
| WWD | Wildwood |  | United States | + |
| CBE | Wiley Ford |  | United States | + |
| AVP | Wilkes-Barre |  | United States |  |
| WBW | Wilkes-Barre |  | United States | + |
| CWX | Willcox |  | United States | + |
| IPT | Williamsport |  | United States |  |
| XWA | Williston |  | United States |  |
| ILL | Willmar |  | United States | + |
| LNN | Willoughby |  | United States | + |
| WOW | Willow |  | United States | + |
| WLW | Willows |  | United States | + |
| ILG | Wilmington |  | United States |  |
| ILM | Wilmington |  | United States |  |
| ILN | Wilmington, OH |  | United States | + |
| WGO | Winchester |  | United States | + |
| WDR | Winder |  | United States | + |
| MWM | Windom |  | United States | + |
| WLD | Winfield |  | United States | + |
| INK | Wink |  | United States | + |
| WMC | Winnemucca |  | United States | + |
| ONA | Winona |  | United States | + |
| INW | Winslow |  | United States | + |
| INT | Winston-Salem |  | United States | + |
| GIF | Winter Haven |  | United States | + |
| ISS | Wiscasset |  | United States | + |
| ISW | Wisconsin Rapids |  | United States | + |
| LNP | Wise |  | United States | + |
| WSM | Wiseman |  | United States | + |
| OLF | Wolf Point |  | United States |  |
| ARV | Woodruff |  | United States | + |
| WWR | Woodward |  | United States | + |
| BJJ | Wooster |  | United States | + |
| ORH | Worcester |  | United States |  |
| WRL | Worland |  | United States | + |
| OTG | Worthington |  | United States | + |
| WRG | Wrangell |  | United States |  |
| WRI | Wrightstown |  | United States | + |
| CYT | Yakataga |  | United States |  |
| YKM | Yakima |  | United States |  |
| YAK | Yakutat |  | United States |  |
| YKN | Yankton |  | United States | + |
| EYR | Yerington |  | United States | + |
| WYB | Yes Bay |  | United States | + |
| YNG | Youngstown |  | United States | + |
| YUM | Yuma |  | United States |  |
| LGF | Yuma Proving Ground |  | United States | + |
| KZB | Zachar Bay |  | United States |  |
| ZZV | Zanesville |  | United States | + |
| ZPH | Zephyrhills |  | United States | + |
| MDY | Midway Atoll |  | United States Minor Outlying Islands | + |
| AWK | Wake Island |  | United States Minor Outlying Islands | + |
| ATI | Artigas |  | Uruguay | + |
| BUV | Bella Union |  | Uruguay | + |
| CYR | Colonia del Sacramento |  | Uruguay | + |
| DZO | Durazno |  | Uruguay | + |
| MLZ | Melo |  | Uruguay | + |
| MVD | Montevideo |  | Uruguay |  |
| PDU | Paysandú |  | Uruguay | + |
| PDP | Punta del Este |  | Uruguay | + |
| RVY | Rivera |  | Uruguay | + |
| STY | Salto |  | Uruguay | + |
| TAW | Tacuarembo |  | Uruguay | + |
| TYT | Treinta y Tres |  | Uruguay | + |
| VCH | Vichadero |  | Uruguay | + |
| AZN | Andijan |  | Uzbekistan | + |
| BHK | Bukhara | Boukhara | Uzbekistan | + |
| FEG | Fergana |  | Uzbekistan | + |
| KSQ | Karshi |  | Uzbekistan | + |
| OQN | Kokand |  | Uzbekistan | + |
| MOK | Muynak |  | Uzbekistan | + |
| NMA | Namangan |  | Uzbekistan | + |
| NVI | Navoi |  | Uzbekistan | + |
| NCU | Nukus | Noukous | Uzbekistan | + |
| SKD | Samarkand | Samarcande | Uzbekistan | + |
| RBZ | Shahrisabz |  | Uzbekistan | + |
| TAS | Tashkent | Tachkent | Uzbekistan | + |
| TVT | Tashkent | Tachkent | Uzbekistan | + |
| TMJ | Termez |  | Uzbekistan | + |
| UGC | Urgench | Ourguentch | Uzbekistan | + |
| AFS | Zarafshan |  | Uzbekistan | + |
| OMN | Zomin |  | Uzbekistan | + |
| ULB | Ambrym |  | Vanuatu | + |
| AUY | Aneityum |  | Vanuatu | + |
| AWD | Aniwa |  | Vanuatu | + |
| CCV | Craig Cove |  | Vanuatu | + |
| DLY | Dillon's Bay |  | Vanuatu | + |
| EAE | Emae |  | Vanuatu | + |
| VLS | Epi Island |  | Vanuatu | + |
| FTA | Futuna, Vanuatu |  | Vanuatu | + |
| ZGU | Gaua |  | Vanuatu | + |
| IPA | Ipota |  | Vanuatu | + |
| LPM | Lamap |  | Vanuatu | + |
| LNB | Lamen Bay |  | Vanuatu | + |
| LOD | Longana |  | Vanuatu | + |
| LNE | Lonorore |  | Vanuatu | + |
| SON | Luganville |  | Vanuatu | + |
| MWF | Maewo |  | Vanuatu | + |
| SWJ | Malekula |  | Vanuatu | + |
| MTV | Mota Lava |  | Vanuatu | + |
| NUS | Norsup |  | Vanuatu | + |
| OLJ | Olpoi |  | Vanuatu | + |
| PBJ | Paama Island |  | Vanuatu | + |
| SSR | Pentecost Island |  | Vanuatu | + |
| VLI | Port Vila |  | Vanuatu | + |
| RCL | Redcliffe |  | Vanuatu | + |
| SLH | Sola |  | Vanuatu | + |
| TAH | Tanna |  | Vanuatu | + |
| TGH | Tongoa |  | Vanuatu | + |
| TOH | Torres Islands |  | Vanuatu | + |
| WLH | Walaha |  | Vanuatu | + |
| AGV | Acarigua |  | Venezuela | + |
| AAO | Anaco |  | Venezuela | + |
| BLA | Barcelona, Venezuela |  | Venezuela | + |
| BNS | Barinas |  | Venezuela | + |
| BRM | Barquisimeto |  | Venezuela | + |
| CBS | Cabimas |  | Venezuela | + |
| CXA | Caicara del Orinoco |  | Venezuela | + |
| CLZ | Calabozo |  | Venezuela | + |
| CAJ | Canaima |  | Venezuela | + |
| PDZ | Capure |  | Venezuela | + |
| CCS | Caracas |  | Venezuela |  |
| CUP | Carúpano |  | Venezuela | + |
| CUV | Casigua El Cubo |  | Venezuela | + |
| CBL | Ciudad Bolívar |  | Venezuela | + |
| SFX | Ciudad Guayana |  | Venezuela | + |
| CZE | Coro |  | Venezuela | + |
| CUM | Cumaná |  | Venezuela | + |
| EOR | El Dorado, Venezuela |  | Venezuela | + |
| ELX | El Tigre |  | Venezuela | + |
| SOM | El Tigre |  | Venezuela | + |
| VIG | El Vigía |  | Venezuela | + |
| EOZ | Elorza |  | Venezuela | + |
| LRV | Gran Roque Island |  | Venezuela | + |
| GUQ | Guanare |  | Venezuela | + |
| GDO | Guasdualito |  | Venezuela | + |
| LPJ | Guayabal |  | Venezuela | + |
| GUI | Güiria |  | Venezuela | + |
| HGE | Higuerote |  | Venezuela | + |
| ICA | Ikabarú |  | Venezuela | + |
| ICC | Isla de Coche |  | Venezuela | + |
| KTV | Kamarata |  | Venezuela | + |
| KAV | Kavanayén |  | Venezuela | + |
| LFR | La Fría |  | Venezuela | + |
| MAR | Maracaibo |  | Venezuela |  |
| MYC | Maracay |  | Venezuela | + |
| PMV | Margarita |  | Venezuela | + |
| MUN | Maturín |  | Venezuela | + |
| MRD | Mérida, Venezuela |  | Venezuela | + |
| PTM | Palmarito |  | Venezuela | + |
| PPH | Paraitepuy de Ikabarú |  | Venezuela | + |
| PYH | Puerto Ayacucho |  | Venezuela | + |
| PBL | Puerto Cabello |  | Venezuela | + |
| PZO | Puerto Ordaz |  | Venezuela | + |
| PPZ | Puerto Paez |  | Venezuela | + |
| LSP | Punto Fijo |  | Venezuela | + |
| SVZ | San Antonio del Táchira |  | Venezuela | + |
| STB | San Carlos del Zulia |  | Venezuela | + |
| SCI | San Cristóbal, Venezuela |  | Venezuela | + |
| SNF | San Felipe |  | Venezuela | + |
| SFD | San Fernando de Apure |  | Venezuela | + |
| SVV | San Salvador de Paul |  | Venezuela | + |
| SBB | Santa Bárbara, Venezuela |  | Venezuela | + |
| SNV | Santa Elena de Uairén |  | Venezuela | + |
| STD | Santo Domingo, Venezuela |  | Venezuela | + |
| TUV | Tucupita |  | Venezuela | + |
| TMO | Tumeremo |  | Venezuela | + |
| WOK | Uonquén |  | Venezuela | + |
| URM | Urimán |  | Venezuela | + |
| VLN | Valencia, Venezuela |  | Venezuela | + |
| VLV | Valera |  | Venezuela | + |
| VDP | Valle de la Pascua |  | Venezuela | + |
| BMV | Buon Ma Thuot |  | Vietnam | + |
| CAH | Ca Mau |  | Vietnam | + |
| VCA | Can Tho |  | Vietnam | + |
| VCL | Chu Lai |  | Vietnam | + |
| VCS | Con Dao |  | Vietnam | + |
| DLI | Da Lat |  | Vietnam | + |
| DAD | Da Nang |  | Vietnam | + |
| DIN | Dien Bien Phu |  | Vietnam | + |
| VDH | Dong Hoi |  | Vietnam | + |
| HPH | Haiphong | Haïphong | Vietnam | + |
| HAN | Hanoi | Hanoï | Vietnam |  |
| SGN | Ho Chi Minh City | Hô Chi Minh-Ville | Vietnam |  |
| HUI | Huế |  | Vietnam | + |
| LTH | Long Thanh |  | Vietnam | + |
| SQH | Mai Son |  | Vietnam | + |
| CXR | Nha Trang |  | Vietnam | + |
| HOO | Nhơn Cơ |  | Vietnam | + |
| PHA | Phan Rang |  | Vietnam | + |
| PQC | Phu Quoc |  | Vietnam | + |
| PXU | Pleiku |  | Vietnam | + |
| UIH | Quy Nhon |  | Vietnam | + |
| VKG | Rach Gia |  | Vietnam | + |
| SOA | Sóc Trăng |  | Vietnam | + |
| THD | Thanh Hóa |  | Vietnam | + |
| TBB | Tuy Hoa |  | Vietnam | + |
| VDO | Van Don |  | Vietnam | + |
| VII | Vinh |  | Vietnam | + |
| VTG | Vũng Tàu |  | Vietnam | + |
| FUT | Futuna, Wallis and Futuna |  | Wallis and Futuna | + |
| WLS | Wallis Island | Wallis | Wallis and Futuna | + |
| VIL | Dakhla |  | Western Sahara (disputed territory) | + |
| EUN | El Aaiún | Laâyoune | Western Sahara (disputed territory) | + |
| SMW | Smara |  | Western Sahara (disputed territory) | + |
| EAB | Abs |  | Yemen | + |
| ADE | Aden |  | Yemen | + |
| WDA | Ain |  | Yemen | + |
| BYD | Al-Bayda, Yemen |  | Yemen | + |
| BUK | Al-Bough |  | Yemen | + |
| AAY | Al Ghaydah |  | Yemen | + |
| RXA | Ar Rawdah |  | Yemen | + |
| AXK | Ataq |  | Yemen | + |
| BHN | Beihan |  | Yemen | + |
| DAH | Dathina |  | Yemen | + |
| KAM | Kamaran |  | Yemen | + |
| MYN | Marib |  | Yemen | + |
| RIY | Mukalla |  | Yemen | + |
| UKR | Mukayras |  | Yemen | + |
| SYE | Sa'dah |  | Yemen | + |
| SAH | Sanaa |  | Yemen |  |
| GXF | Seiyun |  | Yemen | + |
| SCT | Socotra |  | Yemen | + |
| TAI | Taiz |  | Yemen | + |
| CGJ | Chingola |  | Zambia | + |
| CIP | Chipata |  | Zambia | + |
| CGX | Chunga |  | Zambia | + |
| JEK | Jeki |  | Zambia | + |
| KLB | Kalabo |  | Zambia | + |
| UMB | Kalumbila |  | Zambia | + |
| KMZ | Kaoma |  | Zambia | + |
| ZKB | Kasaba Bay |  | Zambia | + |
| KAA | Kasama |  | Zambia | + |
| KIW | Kitwe |  | Zambia | + |
| LVI | Livingstone |  | Zambia | + |
| RYL | Lower Zambezi |  | Zambia | + |
| LXU | Lukulu |  | Zambia | + |
| LUN | Lusaka |  | Zambia |  |
| MNS | Mansa |  | Zambia | + |
| MMQ | Mbala |  | Zambia | + |
| MFU | Mfuwe |  | Zambia | + |
| MNR | Mongu |  | Zambia | + |
| NLA | Ndola |  | Zambia | + |
| ZGM | Ngoma |  | Zambia | + |
| SXG | Senanga |  | Zambia | + |
| SJQ | Sesheke |  | Zambia | + |
| SLI | Solwezi |  | Zambia | + |
| BBZ | Zambezi |  | Zambia | + |
| BUQ | Bulawayo |  | Zimbabwe | + |
| BZH | Bumi |  | Zimbabwe | + |
| CHJ | Chipinge |  | Zimbabwe | + |
| BFO | Chiredzi |  | Zimbabwe | + |
| MJW | Gonarezhou |  | Zimbabwe | + |
| GWE | Gweru |  | Zimbabwe | + |
| HRE | Harare |  | Zimbabwe |  |
| HWN | Hwange |  | Zimbabwe | + |
| WKI | Hwange |  | Zimbabwe | + |
| KAB | Kariba |  | Zimbabwe | + |
| MVZ | Masvingo |  | Zimbabwe | + |
| UTA | Mutare |  | Zimbabwe | + |
| VFA | Victoria Falls |  | Zimbabwe | + |

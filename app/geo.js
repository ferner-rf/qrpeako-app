// Locators, distance / bearing and the country of a call. The prefix list covers the usual entities, not every DXCC rule;
// positions are rough centres, used only when a station has not sent its locator (shown with "about").
export function gridOf(lat, lon) { const x = Math.min(359.9999, Math.max(0, lon + 180)), y = Math.min(179.9999, Math.max(0, lat + 90)), A = n => String.fromCharCode(65 + n); return A(x / 20 | 0) + A(y / 10 | 0) + (x % 20 / 2 | 0) + (y % 10 | 0) + (A((x % 2) * 12 | 0) + A((y % 1) * 24 | 0)).toLowerCase(); }
export function gridLL(g) {                       // centre of a 4-character locator: [lat, lon] in degrees
  if (!/^[A-R]{2}[0-9]{2}/i.test(g || '')) return null;
  g = g.toUpperCase();
  return [(g.charCodeAt(1) - 65) * 10 - 90 + Number(g[3]) + 0.5, (g.charCodeAt(0) - 65) * 20 - 180 + Number(g[2]) * 2 + 1];
}
export function path(a, b) {                      // short path: { km, deg } from a to b
  if (!a || !b) return null;
  const r = Math.PI / 180, dl = (b[1] - a[1]) * r, s = Math.sin, c = Math.cos, A = a[0] * r, B = b[0] * r;
  const x = s((B - A) / 2) ** 2 + c(A) * c(B) * s(dl / 2) ** 2;
  return { km: Math.round(12742 * Math.asin(Math.sqrt(x))), deg: Math.round((Math.atan2(s(dl) * c(B), c(A) * s(B) - s(A) * c(B) * c(dl)) / r + 360) % 360) };
}
const T = `Austria|47|14|OE
Germany|51|10|DA DB DC DD DF DG DH DI DJ DK DL DM DN DO DP DQ DR
Switzerland|47|8|HB
Liechtenstein|47|9.5|HB0
Italy|43|12|I
Sardinia|40|9|IS IM0
France|46|2|F TM
Corsica|42|9|TK
Spain|40|-4|EA EB EC ED EE EF EG EH AM AN AO
Balearic Islands|39.5|3|EA6 EB6 EC6
Canary Islands|28|-16|EA8 EB8 EC8
Ceuta and Melilla|35.5|-4|EA9
Portugal|39.5|-8|CT CR CS
Madeira|32.7|-17|CT3 CR3 CS3
Azores|38|-27|CU
England|52.5|-1.5|G M 2E
Scotland|56.5|-4|GM MM 2M
Wales|52.3|-3.7|GW MW 2W
Northern Ireland|54.6|-6.7|GI MI 2I
Isle of Man|54.2|-4.5|GD MD 2D
Jersey|49.2|-2.1|GJ MJ
Guernsey|49.5|-2.6|GU MU
Ireland|53|-8|EI EJ
Netherlands|52|5.5|PA PB PC PD PE PF PG PH PI
Belgium|50.7|4.5|ON OO OP OQ OR OS OT
Luxembourg|49.7|6.1|LX
Denmark|56|10|OU OV OW OZ
Faroe Islands|62|-7|OY
Greenland|66|-45|OX
Norway|62|10|LA LB LC LG LI LJ LN
Svalbard|78|16|JW
Sweden|61|15|SA SB SC SD SE SF SG SH SI SJ SK SL SM 7S 8S
Finland|63|27|OF OG OH OI
Aland Islands|60.2|20|OH0
Iceland|65|-18|TF
Estonia|59|26|ES
Latvia|57|25|YL
Lithuania|55.4|24|LY
Poland|52|19|SN SO SP SQ SR 3Z HF
Czech Republic|50|15|OK OL
Slovakia|48.7|19.5|OM
Hungary|47|19|HA HG
Slovenia|46|15|S5
Croatia|45|16|9A
Bosnia-Herzegovina|44|18|E7
Serbia|44|21|YT YU
Kosovo|42.6|21|Z6
Montenegro|42.7|19.3|4O
North Macedonia|41.6|21.7|Z3
Albania|41|20|ZA
Greece|39|22|SV SW SX SY SZ J4
Crete|35.2|25|SV9
Dodecanese|36.2|28|SV5
Bulgaria|42.7|25|LZ
Romania|46|25|YO YP YQ YR
Moldova|47|29|ER
Ukraine|49|32|UR US UT UU UV UW UX UY UZ EM EN EO
Belarus|53.5|28|EU EV EW
European Russia|55|40|R U RA RK RN RU RV RW RX RZ UA
Asiatic Russia|58|85|RA9 RA0 R9 R0 R8 RK9 RK0 RN9 RN0 RU9 RU0 RV9 RV0 RW9 RW0 RX9 RX0 RZ9 RZ0 UA9 UA0 UA8 RT9 RT0 RC9
Kaliningrad|54.7|21|UA2 RA2 R2F RK2F
Malta|36|14.4|9H
San Marino|44|12.5|T7
Vatican|41.9|12.5|HV
Monaco|43.7|7.4|3A
Andorra|42.5|1.5|C3
Gibraltar|36.1|-5.4|ZB
Cyprus|35|33|5B C4 P3 H2
Turkey|39|35|TA TB TC YM
Israel|31.5|35|4X 4Z
Lebanon|34|36|OD
Jordan|31|36|JY
Saudi Arabia|24|45|HZ 7Z
United Arab Emirates|24|54|A6
Qatar|25.3|51.2|A7
Kuwait|29.3|47.6|9K
Oman|21|57|A4
Bahrain|26|50.5|A9
Iraq|33|44|YI
Iran|32|53|EP EQ
Georgia|42|43.5|4L
Armenia|40|45|EK
Azerbaijan|40.4|48|4J 4K
Kazakhstan|48|67|UN UO UP UQ
Uzbekistan|41|64|UK UJ UL UM
India|22|79|VU AT AU
Pakistan|30|70|AP
Sri Lanka|7|81|4S
Thailand|15|101|HS E2
Vietnam|16|107|3W XV
Malaysia|4|102|9M
Singapore|1.3|103.8|9V
Indonesia|-3|117|YB YC YD YE YF YG YH 7A 8A
Philippines|13|122|DU DV DW DX DY DZ 4F
China|35|104|B
Hong Kong|22.3|114.2|VR
Taiwan|23.7|121|BM BN BO BP BQ BU BV BW BX
South Korea|36.5|128|HL DS DT 6K 6L 6M 6N
Japan|36|138|JA JE JF JG JH JI JJ JK JL JM JN JO JP JQ JR JS 7J 7K 7L 7M 7N 8J 8N
Mongolia|47|105|JT JU JV
Australia|-26|134|VK AX
New Zealand|-41|174|ZL ZM
Hawaii|21|-157|KH6 KH7 WH6 NH6 AH6 WH7 NH7 AH7
Guam|13.5|144.8|KH2 WH2 NH2 AH2
Fiji|-18|178|3D2
New Caledonia|-21.5|165.5|FK
French Polynesia|-17.5|-149.5|FO
United States|39|-98|K W N AA AB AC AD AE AF AG AI AJ AK
Alaska|64|-150|KL WL NL AL
Puerto Rico|18.2|-66.4|KP4 WP4 NP4 KP3 WP3 NP3
US Virgin Islands|18|-64.8|KP2 WP2 NP2
Canada|55|-100|VE VA VO VY CF CG
Mexico|23|-102|XE XF 4A 4B 4C
Cuba|22|-79|CO CM T4
Dominican Republic|19|-70.7|HI
Jamaica|18.1|-77.3|6Y
Martinique|14.6|-61|FM
Guadeloupe|16.2|-61.5|FG
French Guiana|4|-53|FY
Reunion|-21.1|55.5|FR
Barbados|13.2|-59.5|8P
Trinidad and Tobago|10.4|-61.3|9Y 9Z
Curacao|12.2|-69|PJ2
Bonaire|12.2|-68.3|PJ4
Aruba|12.5|-70|P4
Costa Rica|10|-84|TI TE
Panama|9|-80|HP HO H3
Guatemala|15.5|-90.3|TG TD
Honduras|15|-86.5|HR
Nicaragua|13|-85|YN
El Salvador|13.7|-89|YS
Colombia|4|-73|HK HJ 5K
Venezuela|7|-66|YV YW YX YY
Ecuador|-1.5|-78.5|HC HD
Peru|-10|-76|OA OB OC
Bolivia|-17|-65|CP
Brazil|-11|-52|PP PQ PR PS PT PU PV PW PX PY ZV ZW ZX ZY ZZ
Paraguay|-23.5|-58|ZP
Uruguay|-33|-56|CX CV CW
Argentina|-35|-64|LU LO LP LQ LR LS LT LV LW AY AZ L2
Chile|-33|-71|CE CA CB CC CD XQ XR 3G
Morocco|32|-6|CN
Algeria|28|2|7X
Tunisia|34|9|3V TS
Libya|27|17|5A
Egypt|27|30|SU
Senegal|14.5|-14.5|6W
Cape Verde|16|-24|D4
Ghana|8|-1|9G
Nigeria|9|8|5N
Kenya|0|38|5Z
Tanzania|-6|35|5H
Uganda|1|32|5X
Ethiopia|9|39|ET
Madagascar|-19|46.5|5R
Mauritius|-20.3|57.5|3B8
Zambia|-13.5|28|9J
Zimbabwe|-19|29.5|Z2
Namibia|-22|17|V5
Botswana|-22|24|A2
Kyrgyzstan|41.5|75|EX
Turkmenistan|39|59.5|EZ
Tajikistan|38.8|71|EY
Syria|35|38.5|YK
Yemen|15.5|47.5|7O
Afghanistan|34|66|YA T6
Bangladesh|24|90|S2 S3
Maldives|3.5|73.2|8Q
Myanmar|21|96|XZ XY
Laos|18.5|103.5|XW
Cambodia|12.5|105|XU
Brunei|4.5|114.6|V8
Timor-Leste|-8.8|125.7|4W
Papua New Guinea|-6.5|145|P2
Solomon Islands|-9|160|H4
Vanuatu|-16|167|YJ
Samoa|-13.8|-172|5W
Tonga|-21.2|-175.2|A3
Micronesia|6.9|158.2|V6
Marshall Islands|7.1|171.2|V7
Palau|7.4|134.5|T8
Nauru|-0.5|166.9|C2
Haiti|19|-72.5|HH 4V
Belize|17|-88.7|V3
Guyana|5|-59|8R
Suriname|4|-56|PZ
Bahamas|24.5|-76|C6
Cayman Islands|19.3|-81.3|ZF
Bermuda|32.3|-64.7|VP9
Turks and Caicos|21.8|-72|VP5
British Virgin Islands|18.4|-64.6|VP2V
Antigua and Barbuda|17.1|-61.8|V2
St. Kitts and Nevis|17.3|-62.7|V4
St. Lucia|13.9|-61|J6
Dominica|15.4|-61.3|J7
St. Vincent|13.2|-61.2|J8
Grenada|12.1|-61.7|J3
Falkland Islands|-51.7|-59|VP8
St. Helena|-16|-5.7|ZD7
Ascension Island|-7.9|-14.4|ZD8
Mauritania|20|-10.5|5T
Mali|17|-4|TZ
Niger|17|9|5U
Chad|15|19|TT
Sudan|15.5|30|ST
South Sudan|7.5|30|Z8
Eritrea|15|39|E3
Djibouti|11.7|42.6|J2
Somalia|6|46|T5 6O
Gambia|13.4|-15.5|C5
Guinea-Bissau|12|-15|J5
Guinea|10.5|-11|3X
Sierra Leone|8.5|-11.8|9L
Liberia|6.5|-9.5|EL
Cote d'Ivoire|7.5|-5.5|TU
Burkina Faso|12.5|-1.5|XT
Togo|8.5|1|5V
Benin|9.5|2.3|TY
Cameroon|6|12.5|TJ
Gabon|-0.7|11.7|TR
Equatorial Guinea|1.7|10.3|3C
Sao Tome and Principe|0.3|6.6|S9
Central African Republic|6.7|20.7|TL
Congo|-1|15.5|TN
DR Congo|-3|23.5|9Q
Rwanda|-2|30|9X
Burundi|-3.3|30|9U
Angola|-12|17.5|D2 D3
Mozambique|-18|35|C9
Malawi|-13|34|7Q
Lesotho|-29.5|28.3|7P
Eswatini|-26.5|31.5|3DA
Seychelles|-4.7|55.5|S7
Comoros|-12|44|D6
South Africa|-29|24|ZR ZS ZT ZU`;
const PFX = new Map();
for (const l of T.split('\n')) { const [name, lat, lon, p] = l.split('|'), c = { name, ll: [+lat, +lon] }; for (const x of p.split(' ')) PFX.set(x, c); }
// Guantanamo-style exceptions are left out. F/OE3ABC counts as France, OE3ABC/P as Austria.
export function country(call) {
  let c = String(call || '').toUpperCase();
  if (c.includes('/')) {
    const part = c.split('/').filter(x => !/^(P|M|MM|AM|QRP|A|\d)$/.test(x));
    c = part.length > 1 ? part.reduce((a, b) => b.length < a.length ? b : a) : part[0] || c;
  }
  for (let n = Math.min(4, c.length); n > 0; n--) { const x = PFX.get(c.slice(0, n)); if (x) return x; }
  return null;
}

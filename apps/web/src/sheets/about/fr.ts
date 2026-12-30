/** Ce que fait chaque fonction de Sheets, en une phrase. Mêmes lignes et même ordre que dans en.ts. */
export default `# Mathématiques
SUM|Additionne des nombres.
PRODUCT|Multiplie des nombres.
SUMIF|Additionne les nombres qui remplissent une condition.
SUMIFS|Additionne les nombres qui remplissent plusieurs conditions.
SUMPRODUCT|Multiplie des plages cellule par cellule et additionne les résultats.
SUMSQ|Additionne les carrés de nombres.
SUMX2MY2|Additionne les différences des carrés de deux plages.
SUMX2PY2|Additionne les carrés de deux plages.
SUMXMY2|Additionne les carrés des différences entre deux plages.
SUBTOTAL|Additionne, compte ou fait la moyenne d’une liste, sans les lignes filtrées ni les autres sous-totaux.
AGGREGATE|Additionne, compte ou classe une liste et peut ignorer les erreurs et les lignes masquées.
PERCENTOF|La part de certaines valeurs dans un total.
ROUND|Arrondit à un nombre de décimales.
ROUNDUP|Arrondit en s’éloignant de zéro.
ROUNDDOWN|Arrondit vers zéro.
MROUND|Arrondit au multiple le plus proche.
INT|Arrondit au nombre entier inférieur.
TRUNC|Supprime les décimales.
CEILING|Arrondit au multiple supérieur.
CEILING.MATH|Arrondit au multiple supérieur, avec le sens choisi pour les nombres négatifs.
CEILING.PRECISE|Arrondit au multiple supérieur, quel que soit le signe.
ISO.CEILING|Arrondit au multiple supérieur, quel que soit le signe.
FLOOR|Arrondit au multiple inférieur.
FLOOR.MATH|Arrondit au multiple inférieur, avec le sens choisi pour les nombres négatifs.
FLOOR.PRECISE|Arrondit au multiple inférieur, quel que soit le signe.
EVEN|Arrondit au nombre pair suivant.
ODD|Arrondit au nombre impair suivant.
ABS|Le nombre sans son signe.
SIGN|1, 0 ou -1 pour un nombre positif, nul ou négatif.
MOD|Le reste d’une division.
QUOTIENT|La partie entière d’une division.
POWER|Un nombre élevé à une puissance.
SQRT|La racine carrée.
SQRTPI|La racine carrée d’un nombre multiplié par pi.
EXP|Le nombre e élevé à une puissance.
LN|Le logarithme népérien.
LOG|Le logarithme dans la base de votre choix.
LOG10|Le logarithme en base 10.
PI|Le nombre pi.
RAND|Un nombre au hasard entre 0 et 1.
RANDBETWEEN|Un nombre entier au hasard entre deux autres.
FACT|La factorielle : 5 donne 5×4×3×2×1.
FACTDOUBLE|La double factorielle : 7 donne 7×5×3×1.
COMBIN|De combien de façons choisir des éléments dans un groupe.
COMBINA|De combien de façons choisir des éléments quand chacun peut revenir.
PERMUT|Dans combien d’ordres choisir des éléments dans un groupe.
PERMUTATIONA|Dans combien d’ordres choisir des éléments quand chacun peut revenir.
MULTINOMIAL|La factorielle d’une somme divisée par les factorielles de ses parties.
GCD|Le plus grand nombre qui les divise tous.
LCM|Le plus petit nombre que tous divisent.
SERIESSUM|La somme d’une série de puissances.
ROMAN|Écrit un nombre en chiffres romains.
ARABIC|Lit des chiffres romains comme un nombre.
SIN|Le sinus d’un angle en radians.
COS|Le cosinus d’un angle en radians.
TAN|La tangente d’un angle en radians.
COT|La cotangente d’un angle.
SEC|La sécante d’un angle.
CSC|La cosécante d’un angle.
ASIN|L’angle dont c’est le sinus.
ACOS|L’angle dont c’est le cosinus.
ATAN|L’angle dont c’est la tangente.
ATAN2|L’angle d’un point vu depuis l’origine.
ACOT|L’angle dont c’est la cotangente.
SINH|Le sinus hyperbolique.
COSH|Le cosinus hyperbolique.
TANH|La tangente hyperbolique.
COTH|La cotangente hyperbolique.
SECH|La sécante hyperbolique.
CSCH|La cosécante hyperbolique.
ASINH|L’argument sinus hyperbolique.
ACOSH|L’argument cosinus hyperbolique.
ATANH|L’argument tangente hyperbolique.
ACOTH|L’argument cotangente hyperbolique.
DEGREES|Convertit des radians en degrés.
RADIANS|Convertit des degrés en radians.
MMULT|Multiplie deux matrices.
MDETERM|Le déterminant d’une matrice.
MINVERSE|L’inverse d’une matrice.
MUNIT|Une matrice avec des 1 d’un coin à l’autre.
# Statistiques
AVERAGE|La moyenne.
AVERAGEIF|La moyenne des nombres qui remplissent une condition.
AVERAGEIFS|La moyenne des nombres qui remplissent plusieurs conditions.
AVERAGEA|La moyenne, où le texte vaut 0 et TRUE vaut 1.
COUNT|Compte les cellules qui contiennent un nombre.
COUNTA|Compte les cellules qui ne sont pas vides.
COUNTBLANK|Compte les cellules vides.
COUNTIF|Compte les cellules qui remplissent une condition.
COUNTIFS|Compte les lignes qui remplissent plusieurs conditions.
MAX|Le plus grand nombre.
MIN|Le plus petit nombre.
MAXIFS|Le plus grand nombre qui remplit des conditions.
MINIFS|Le plus petit nombre qui remplit des conditions.
MAXA|La plus grande valeur, où le texte vaut 0 et TRUE vaut 1.
MINA|La plus petite valeur, où le texte vaut 0 et TRUE vaut 1.
LARGE|Le deuxième, troisième ou énième plus grand nombre.
SMALL|Le deuxième, troisième ou énième plus petit nombre.
MEDIAN|Le nombre du milieu.
MODE.SNGL|Le nombre le plus fréquent.
MODE.MULT|Tous les nombres les plus fréquents.
RANK.EQ|La place d’un nombre dans un classement ; les ex æquo partagent la meilleure place.
RANK.AVG|La place d’un nombre dans un classement ; les ex æquo partagent la place moyenne.
PERCENTILE.INC|La valeur au-dessous de laquelle se trouve une part des nombres.
PERCENTILE.EXC|La valeur au-dessous de laquelle se trouve une part des nombres, sans les extrêmes.
QUARTILE.INC|La valeur au quart, à la moitié ou aux trois quarts des nombres.
QUARTILE.EXC|La valeur au quart, à la moitié ou aux trois quarts, sans les extrêmes.
PERCENTRANK.INC|La part des nombres situés au-dessous de celui-ci.
PERCENTRANK.EXC|La part des nombres situés au-dessous de celui-ci, sans les extrêmes.
TRIMMEAN|La moyenne sans les valeurs les plus extrêmes.
GEOMEAN|La moyenne géométrique, pour les taux de croissance.
HARMEAN|La moyenne harmonique, pour les vitesses et les prix.
STDEV.S|L’écart type d’un échantillon.
STDEV.P|L’écart type de l’ensemble.
STDEVA|L’écart type d’un échantillon, où le texte vaut 0 et TRUE vaut 1.
STDEVPA|L’écart type de l’ensemble, où le texte vaut 0 et TRUE vaut 1.
VAR.S|La variance d’un échantillon.
VAR.P|La variance de l’ensemble.
VARA|La variance d’un échantillon, où le texte vaut 0 et TRUE vaut 1.
VARPA|La variance de l’ensemble, où le texte vaut 0 et TRUE vaut 1.
DEVSQ|La somme des carrés des écarts à la moyenne.
AVEDEV|L’écart moyen à la moyenne.
SKEW|Si les valeurs penchent d’un côté, pour un échantillon.
SKEW.P|Si les valeurs penchent d’un côté, pour l’ensemble.
KURT|Le poids des valeurs extrêmes.
STANDARDIZE|À combien d’écarts types une valeur se trouve de la moyenne.
FREQUENCY|Compte combien de nombres tombent dans chaque classe.
CORREL|À quel point deux listes évoluent ensemble, de -1 à 1.
PEARSON|À quel point deux listes évoluent ensemble, de -1 à 1.
RSQ|La part d’une liste que l’autre explique, de 0 à 1.
COVARIANCE.P|Comment deux listes varient ensemble, pour l’ensemble.
COVARIANCE.S|Comment deux listes varient ensemble, pour un échantillon.
SLOPE|La pente de la droite qui passe par les points.
INTERCEPT|L’endroit où la droite des points coupe l’axe.
STEYX|À quelle distance de leur droite se trouvent les points.
FORECAST.LINEAR|Ce que la droite des points annonce pour un nouveau x.
TREND|Des valeurs sur la droite qui passe par les points.
FORECAST.ETS|La suite probable, d’après la pente et les saisons observées.
FORECAST.ETS.CONFINT|De combien la prévision peut s’écarter, vers le haut ou le bas.
FORECAST.ETS.SEASONALITY|Après combien de points les hausses et les baisses se répètent.
FORECAST.ETS.STAT|Une mesure de la qualité de la prévision.
GROWTH|Des valeurs sur la courbe de croissance qui passe par les points.
LINEST|La droite la plus proche des points, même avec plusieurs causes, et sa qualité.
LOGEST|La courbe de croissance la plus proche des points, et sa qualité.
CONFIDENCE.NORM|À quelle distance de la moyenne trouvée la vraie moyenne peut se situer.
CONFIDENCE.T|À quelle distance de la moyenne trouvée la vraie moyenne peut se situer, pour un petit échantillon.
T.TEST|La probabilité que deux groupes ne diffèrent que par hasard.
Z.TEST|La probabilité d’une moyenne aussi élevée par hasard.
F.TEST|La probabilité que deux groupes aient la même dispersion.
CHISQ.TEST|La probabilité que des effectifs ne diffèrent de ceux attendus que par hasard.
PROB|La probabilité qu’une valeur se situe entre deux bornes.
NORM.DIST|La courbe en cloche pour une moyenne et un écart type.
NORM.INV|La valeur sur une courbe en cloche pour une probabilité.
NORM.S.DIST|La courbe en cloche standard.
NORM.S.INV|La valeur sur la courbe en cloche standard pour une probabilité.
GAUSS|La probabilité entre la moyenne et un nombre d’écarts types.
PHI|La hauteur de la courbe en cloche standard.
LOGNORM.DIST|La courbe des valeurs dont le logarithme suit une courbe en cloche.
LOGNORM.INV|La valeur sur cette courbe pour une probabilité.
T.DIST|La courbe de Student, pour les petits échantillons.
T.DIST.RT|La probabilité au-dessus d’une valeur sur la courbe de Student.
T.DIST.2T|La probabilité des deux côtés de la courbe de Student.
T.INV|La valeur sur la courbe de Student pour une probabilité.
T.INV.2T|La valeur sur la courbe de Student pour une probabilité des deux côtés.
CHISQ.DIST|La courbe du khi-deux.
CHISQ.DIST.RT|La probabilité au-dessus d’une valeur sur la courbe du khi-deux.
CHISQ.INV|La valeur sur la courbe du khi-deux pour une probabilité.
CHISQ.INV.RT|La valeur sur la courbe du khi-deux pour la probabilité au-dessus.
F.DIST|La courbe de Fisher, pour comparer des dispersions.
F.DIST.RT|La probabilité au-dessus d’une valeur sur la courbe de Fisher.
F.INV|La valeur sur la courbe de Fisher pour une probabilité.
F.INV.RT|La valeur sur la courbe de Fisher pour la probabilité au-dessus.
BINOM.DIST|La probabilité d’un nombre de succès sur autant d’essais.
BINOM.DIST.RANGE|La probabilité que les succès se situent entre deux nombres.
BINOM.INV|Le nombre de succès qui correspond à une probabilité.
NEGBINOM.DIST|La probabilité d’un nombre d’échecs avant assez de succès.
HYPGEOM.DIST|La probabilité d’un nombre de bons tirages sans remise.
POISSON.DIST|La probabilité d’un nombre d’événements dans une période.
EXPON.DIST|La probabilité d’attendre aussi longtemps le prochain événement.
WEIBULL.DIST|La courbe de la durée de vie des choses.
GAMMA.DIST|La courbe gamma, pour les temps d’attente.
GAMMA.INV|La valeur sur la courbe gamma pour une probabilité.
BETA.DIST|La courbe bêta, pour des parts.
BETA.INV|La valeur sur la courbe bêta pour une probabilité.
GAMMA|La fonction gamma, une factorielle pour tous les nombres.
GAMMALN|Le logarithme de la fonction gamma.
GAMMALN.PRECISE|Le logarithme de la fonction gamma.
FISHER|La transformation de Fisher d’une corrélation.
FISHERINV|Le retour de la transformation de Fisher.
# Argent
PMT|Le remboursement par période d’un prêt.
IPMT|Les intérêts dans un remboursement de prêt.
PPMT|La part d’un remboursement qui réduit la dette du prêt.
CUMIPMT|Les intérêts payés entre deux remboursements d’un prêt.
CUMPRINC|La dette remboursée entre deux paiements d’un prêt.
ISPMT|Les intérêts d’une période quand on rembourse chaque fois la même somme.
NPER|Le nombre de paiements d’un prêt ou d’une épargne.
RATE|Le taux d’intérêt par période d’un prêt.
PV|Ce que des paiements futurs valent aujourd’hui.
FV|Ce que devient une épargne avec les intérêts.
FVSCHEDULE|Ce que devient une somme avec des taux d’intérêt qui changent.
NPV|Ce qu’une suite de montants annuels vaut aujourd’hui.
XNPV|Ce que des montants à des dates données valent aujourd’hui.
IRR|Le rendement annuel d’un investissement.
XIRR|Le rendement annuel de montants à des dates données.
MIRR|Le rendement annuel quand prêt et épargne ont des taux différents.
RRI|Le taux de croissance d’une somme à une autre.
PDURATION|Le nombre de périodes pour qu’une somme atteigne une autre.
EFFECT|Le taux annuel réel quand les intérêts sont ajoutés plusieurs fois par an.
NOMINAL|Le taux annuel affiché pour un taux réel.
SLN|La perte de valeur annuelle, toujours la même.
SYD|La perte de valeur d’une année, plus forte au début.
DB|La perte de valeur d’une année, selon un pourcentage fixe.
DDB|La perte de valeur d’une année, deux fois plus rapide.
VDB|La perte de valeur entre deux moments.
AMORLINC|L’amortissement linéaire français d’une année.
AMORDEGRC|L’amortissement dégressif français d’une année.
PRICE|Le prix d’une obligation.
PRICEDISC|Le prix d’une obligation vendue au-dessous de sa valeur.
PRICEMAT|Le prix d’une obligation qui paie ses intérêts à la fin.
YIELD|Le rendement annuel d’une obligation.
YIELDDISC|Le rendement annuel d’une obligation vendue au-dessous de sa valeur.
YIELDMAT|Le rendement annuel d’une obligation qui paie ses intérêts à la fin.
ODDLPRICE|Le prix d’une obligation dont la dernière période est plus courte ou plus longue.
ODDFPRICE|Le prix d’une obligation dont la première période est plus courte ou plus longue.
ODDFYIELD|Le rendement annuel d’une obligation dont la première période est irrégulière.
ODDLYIELD|Le rendement annuel d’une obligation dont la dernière période est plus courte ou plus longue.
ACCRINT|Les intérêts courus d’une obligation depuis son émission.
ACCRINTM|Les intérêts d’une obligation qui les paie à la fin.
DISC|Le taux d’escompte d’une obligation.
INTRATE|Le taux d’intérêt d’une obligation qui paie une seule fois.
RECEIVED|Ce que rapporte à la fin une obligation qui paie une seule fois.
DURATION|Combien de temps l’argent d’une obligation est bloqué en moyenne.
MDURATION|De combien le prix d’une obligation change quand les taux changent.
COUPNUM|Combien de fois une obligation paie encore des intérêts.
COUPNCD|Le prochain jour où une obligation paie des intérêts.
COUPPCD|Le dernier jour où une obligation a payé des intérêts.
COUPDAYS|Le nombre de jours de la période d’intérêts d’une obligation.
COUPDAYBS|Les jours écoulés depuis le dernier paiement d’intérêts.
COUPDAYSNC|Les jours jusqu’au prochain paiement d’intérêts.
TBILLPRICE|Le prix d’un bon du Trésor.
TBILLYIELD|Le rendement d’un bon du Trésor.
TBILLEQ|Le rendement d’un bon du Trésor, comparé à une obligation.
DOLLARDE|Convertit un prix en fractions, comme des seizièmes, en décimales.
DOLLARFR|Convertit un prix en décimales en fractions.
# Dates et heures
TODAY|La date d’aujourd’hui.
NOW|La date et l’heure actuelles.
DATE|Une date à partir d’une année, d’un mois et d’un jour.
TIME|Une heure à partir d’heures, de minutes et de secondes.
DATEVALUE|Lit un texte comme une date.
TIMEVALUE|Lit un texte comme une heure.
YEAR|L’année d’une date.
MONTH|Le mois d’une date, de 1 à 12.
DAY|Le jour du mois.
HOUR|L’heure d’un moment.
MINUTE|Les minutes d’un moment.
SECOND|Les secondes d’un moment.
WEEKDAY|Le jour de la semaine sous forme de nombre.
WEEKNUM|Le numéro de la semaine dans l’année.
ISOWEEKNUM|Le numéro de la semaine selon les calendriers d’Europe et d’Afrique.
DAYS|Les jours entre deux dates.
DAYS360|Les jours entre deux dates quand chaque mois compte 30 jours.
DATEDIF|Les années, mois ou jours entre deux dates, comme un âge.
YEARFRAC|La part d’année entre deux dates.
EDATE|Le même jour quelques mois plus tard ou plus tôt.
EOMONTH|Le dernier jour d’un mois.
WORKDAY|La date quelques jours ouvrés plus tard ou plus tôt.
WORKDAY.INTL|La date quelques jours ouvrés plus tard, avec votre propre week-end.
NETWORKDAYS|Les jours ouvrés entre deux dates.
NETWORKDAYS.INTL|Les jours ouvrés entre deux dates, avec votre propre week-end.
# Texte
CONCAT|Réunit des textes et des plages.
CONCATENATE|Réunit des textes.
TEXTJOIN|Réunit des textes avec un signe entre eux, comme une virgule.
TEXTSPLIT|Répartit un texte dans des cellules.
TEXTBEFORE|Le texte avant un mot ou un signe.
TEXTAFTER|Le texte après un mot ou un signe.
LEFT|Les premières lettres d’un texte.
BAHTTEXT|Un montant écrit en toutes lettres en thaï.
ASC|Rend étroites les lettres japonaises larges.
DBCS|Rend larges les lettres japonaises étroites.
JIS|Identique à DBCS.
RIGHT|Les dernières lettres d’un texte.
MID|Des lettres au milieu d’un texte.
LEN|Le nombre de lettres d’un texte.
UPPER|Met un texte en majuscules.
LOWER|Met un texte en minuscules.
PROPER|Met une majuscule au début de chaque mot.
TRIM|Supprime les espaces en trop.
CLEAN|Supprime les signes qui ne s’impriment pas.
FIND|La place d’un texte dans un autre, en tenant compte des majuscules.
SEARCH|La place d’un texte dans un autre, sans tenir compte des majuscules.
SUBSTITUTE|Remplace un mot dans un texte.
REPLACE|Remplace des lettres à un endroit d’un texte.
REPT|Répète un texte.
EXACT|Si deux textes sont exactement les mêmes.
TEXT|Écrit un nombre ou une date comme vous le dites, sous forme de texte.
VALUE|Lit un texte comme un nombre.
NUMBERVALUE|Lit un texte comme un nombre, avec votre propre signe décimal.
FIXED|Arrondit un nombre et l’écrit comme texte.
DOLLAR|Écrit un nombre comme texte avec le signe du dollar.
T|La valeur si c’est du texte, sinon rien.
CHAR|Le signe qui correspond à un nombre.
CODE|Le nombre du premier signe.
UNICHAR|Le signe d’un nombre Unicode, de toutes les écritures.
UNICODE|Le nombre Unicode du premier signe.
REGEXTEST|Si un texte correspond à un modèle.
REGEXEXTRACT|Extrait d’un texte ce qui correspond à un modèle.
REGEXREPLACE|Remplace ce qui correspond à un modèle.
ARRAYTOTEXT|Écrit toute une plage en un seul texte.
VALUETOTEXT|Écrit n’importe quelle valeur comme texte.
ENCODEURL|Prépare un texte pour une adresse web.
HYPERLINK|Un lien avec votre propre texte.
# Recherche
XLOOKUP|Cherche une valeur dans une liste et donne ce qui est à côté dans une autre.
VLOOKUP|Cherche une valeur dans la première colonne et donne une cellule de sa ligne.
HLOOKUP|Cherche une valeur dans la première ligne et donne une cellule de sa colonne.
LOOKUP|Cherche une valeur dans une liste triée.
MATCH|La place d’une valeur dans une liste.
XMATCH|La place d’une valeur dans une liste, avec plus de façons de chercher.
INDEX|La cellule à une ligne et une colonne d’une plage.
CHOOSE|Une valeur parmi plusieurs, par son numéro.
OFFSET|Une plage située à quelques lignes et colonnes.
INDIRECT|La plage dont le nom est écrit dans un texte.
ADDRESS|Le nom d’une cellule sous forme de texte.
ROW|Le numéro d’une ligne.
COLUMN|Le numéro d’une colonne.
ROWS|Le nombre de lignes d’une plage.
COLUMNS|Le nombre de colonnes d’une plage.
AREAS|Le nombre de parties d’une plage.
FORMULATEXT|La formule d’une cellule, sous forme de texte.
# Logique
IF|Une valeur si c’est vrai, une autre sinon.
IFS|La valeur de la première condition vraie.
SWITCH|Choisit la valeur qui correspond à un cas.
IFERROR|Une autre valeur quand une formule donne une erreur.
IFNA|Une autre valeur quand rien n’est trouvé.
AND|Vrai quand tout est vrai.
OR|Vrai quand au moins une chose est vraie.
XOR|Vrai quand un nombre impair de choses est vrai.
NOT|Change vrai en faux et inversement.
TRUE|La valeur TRUE.
FALSE|La valeur FALSE.
LET|Donne des noms aux étapes d’une formule.
LAMBDA|Crée votre propre fonction.
ISOMITTED|Si cette valeur n’a pas été donnée à une LAMBDA.
# Listes et tableaux
FILTER|Seulement les lignes qui remplissent une condition.
SORT|Trie une plage.
SORTBY|Trie une plage selon une autre.
UNIQUE|Chaque valeur une seule fois.
GROUPBY|Additionne une liste par groupe, avec des totaux.
PIVOTBY|Additionne une liste par groupe, en lignes et en colonnes, avec des totaux.
PIVOT|Un tableau croisé dynamique toujours à jour.
GETPIVOTDATA|Un nombre d’un tableau croisé dynamique, trouvé par ses noms.
SEQUENCE|Une suite de nombres, comme 1, 2, 3.
RANDARRAY|Une plage remplie de nombres au hasard.
TRANSPOSE|Change les lignes en colonnes.
TAKE|Les premières ou dernières lignes et colonnes.
DROP|Enlève les premières ou dernières lignes et colonnes.
CHOOSECOLS|Quelques colonnes d’une plage.
CHOOSEROWS|Quelques lignes d’une plage.
EXPAND|Agrandit une plage et remplit les nouvelles cellules.
TRIMRANGE|Enlève les lignes et colonnes vides sur les bords.
VSTACK|Met des plages les unes sous les autres.
HSTACK|Met des plages les unes à côté des autres.
TOCOL|Met une plage dans une seule colonne.
TOROW|Met une plage dans une seule ligne.
WRAPROWS|Répartit une liste en lignes.
WRAPCOLS|Répartit une liste en colonnes.
MAP|Applique une formule à chaque valeur.
REDUCE|Parcourt une liste et garde un seul résultat.
SCAN|Parcourt une liste et garde chaque étape, comme un cumul.
BYROW|Un résultat pour chaque ligne.
BYCOL|Un résultat pour chaque colonne.
MAKEARRAY|Remplit une plage avec une formule.
WHATIF|Les résultats de formules pour beaucoup de nombres à la fois.
SPARKLINE|Un petit graphique dans une cellule.
DSUM|Additionne une colonne d’une liste, pour les lignes qui remplissent des conditions écrites en cellules.
DAVERAGE|La moyenne d’une colonne, pour les lignes qui remplissent des conditions écrites en cellules.
DCOUNT|Compte les nombres d’une colonne, pour les lignes qui remplissent des conditions écrites en cellules.
DCOUNTA|Compte les cellules remplies d’une colonne, pour les lignes qui remplissent des conditions écrites en cellules.
DGET|La seule valeur de la ligne qui remplit des conditions écrites en cellules.
DMAX|Le plus grand nombre d’une colonne, pour les lignes qui remplissent des conditions écrites en cellules.
DMIN|Le plus petit nombre d’une colonne, pour les lignes qui remplissent des conditions écrites en cellules.
DPRODUCT|Multiplie une colonne, pour les lignes qui remplissent des conditions écrites en cellules.
DSTDEV|L’écart type d’un échantillon, pour les lignes qui remplissent des conditions écrites en cellules.
DSTDEVP|L’écart type de l’ensemble, pour les lignes qui remplissent des conditions écrites en cellules.
DVAR|La variance d’un échantillon, pour les lignes qui remplissent des conditions écrites en cellules.
DVARP|La variance de l’ensemble, pour les lignes qui remplissent des conditions écrites en cellules.
# Ingénierie
CONVERT|Convertit une unité en une autre, comme des miles en kilomètres.
BIN2DEC|De binaire en décimal.
BIN2HEX|De binaire en hexadécimal.
BIN2OCT|De binaire en octal.
DEC2BIN|De décimal en binaire.
DEC2HEX|De décimal en hexadécimal.
DEC2OCT|De décimal en octal.
HEX2BIN|D’hexadécimal en binaire.
HEX2DEC|D’hexadécimal en décimal.
HEX2OCT|D’hexadécimal en octal.
OCT2BIN|D’octal en binaire.
OCT2DEC|D’octal en décimal.
OCT2HEX|D’octal en hexadécimal.
BASE|Écrit un nombre dans une base de 2 à 36.
DECIMAL|Lit un nombre écrit dans une base de 2 à 36.
BITAND|Les bits communs aux deux nombres.
BITOR|Les bits présents dans au moins un nombre.
BITXOR|Les bits présents dans un seul des nombres.
BITLSHIFT|Décale les bits vers la gauche.
BITRSHIFT|Décale les bits vers la droite.
DELTA|1 quand deux nombres sont égaux, sinon 0.
GESTEP|1 quand un nombre atteint un seuil, sinon 0.
ERF|La fonction d’erreur.
ERF.PRECISE|La fonction d’erreur à partir de 0.
ERFC|Ce qui manque à la fonction d’erreur pour atteindre 1.
ERFC.PRECISE|Ce qui manque à la fonction d’erreur pour atteindre 1.
BESSELI|La fonction de Bessel modifiée I.
BESSELJ|La fonction de Bessel J.
BESSELK|La fonction de Bessel modifiée K.
BESSELY|La fonction de Bessel Y.
COMPLEX|Crée un nombre complexe, comme 3+4i.
IMREAL|La partie réelle d’un nombre complexe.
IMAGINARY|La partie imaginaire d’un nombre complexe.
IMABS|Le module d’un nombre complexe.
IMARGUMENT|L’angle d’un nombre complexe.
IMCONJUGATE|Le conjugué d’un nombre complexe : 3+4i donne 3-4i.
IMSUM|Additionne des nombres complexes.
IMSUB|Soustrait des nombres complexes.
IMPRODUCT|Multiplie des nombres complexes.
IMDIV|Divise des nombres complexes.
IMPOWER|Un nombre complexe élevé à une puissance.
IMSQRT|La racine carrée d’un nombre complexe.
IMEXP|Le nombre e élevé à un nombre complexe.
IMLN|Le logarithme népérien d’un nombre complexe.
IMLOG10|Le logarithme en base 10 d’un nombre complexe.
IMLOG2|Le logarithme en base 2 d’un nombre complexe.
IMSIN|Le sinus d’un nombre complexe.
IMCOS|Le cosinus d’un nombre complexe.
IMTAN|La tangente d’un nombre complexe.
IMCOT|La cotangente d’un nombre complexe.
IMSEC|La sécante d’un nombre complexe.
IMCSC|La cosécante d’un nombre complexe.
IMSINH|Le sinus hyperbolique d’un nombre complexe.
IMCOSH|Le cosinus hyperbolique d’un nombre complexe.
IMSECH|La sécante hyperbolique d’un nombre complexe.
IMCSCH|La cosécante hyperbolique d’un nombre complexe.
# Informations
ISBLANK|Si une cellule est vide.
ISNUMBER|Si c’est un nombre.
ISTEXT|Si c’est du texte.
ISNONTEXT|Si c’est autre chose que du texte.
ISLOGICAL|Si c’est TRUE ou FALSE.
ISERROR|Si c’est une erreur.
ISERR|Si c’est une erreur autre que #N/A.
ISNA|Si c’est l’erreur #N/A.
ISEVEN|Si un nombre est pair.
ISODD|Si un nombre est impair.
ISFORMULA|Si une cellule contient une formule.
ISREF|Si c’est un endroit d’une feuille.
N|La valeur sous forme de nombre.
NA|L’erreur #N/A, pour ce qu’on ne sait pas.
TYPE|Le genre de valeur, sous forme de nombre.
ERROR.TYPE|Le genre d’erreur, sous forme de nombre.
CELL|La ligne, la colonne, le nom ou le genre d’une cellule.
INFO|Un renseignement sur le programme, comme le nombre de feuilles.
SHEET|Le numéro d’une feuille.
SHEETS|Le nombre de feuilles du fichier.
# Anciens noms
MODE|Comme MODE.SNGL.
RANK|Comme RANK.EQ.
PERCENTILE|Comme PERCENTILE.INC.
QUARTILE|Comme QUARTILE.INC.
PERCENTRANK|Comme PERCENTRANK.INC.
STDEV|Comme STDEV.S.
STDEVP|Comme STDEV.P.
VAR|Comme VAR.S.
VARP|Comme VAR.P.
COVAR|Comme COVARIANCE.P.
FORECAST|Comme FORECAST.LINEAR.
CONFIDENCE|Comme CONFIDENCE.NORM.
TTEST|Comme T.TEST.
ZTEST|Comme Z.TEST.
FTEST|Comme F.TEST.
CHITEST|Comme CHISQ.TEST.
NORMDIST|Comme NORM.DIST.
NORMINV|Comme NORM.INV.
NORMSDIST|Comme NORM.S.DIST.
NORMSINV|Comme NORM.S.INV.
LOGNORMDIST|L’ancien LOGNORM.DIST.
LOGINV|Comme LOGNORM.INV.
TDIST|L’ancien T.DIST.RT et T.DIST.2T.
TINV|Comme T.INV.2T.
CHIDIST|Comme CHISQ.DIST.RT.
CHIINV|Comme CHISQ.INV.RT.
FDIST|Comme F.DIST.RT.
FINV|Comme F.INV.RT.
BINOMDIST|Comme BINOM.DIST.
CRITBINOM|Comme BINOM.INV.
NEGBINOMDIST|L’ancien NEGBINOM.DIST.
HYPGEOMDIST|L’ancien HYPGEOM.DIST.
POISSON|Comme POISSON.DIST.
EXPONDIST|Comme EXPON.DIST.
WEIBULL|Comme WEIBULL.DIST.
GAMMADIST|Comme GAMMA.DIST.
GAMMAINV|Comme GAMMA.INV.
BETADIST|L’ancien BETA.DIST.
BETAINV|Comme BETA.INV.
`;

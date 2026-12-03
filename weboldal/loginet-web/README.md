# LogiNet weboldal és szállításkövető ügyfélportál

A „LogiNet 2030” projekt céges weboldala és ügyfélportálja (projektterv 4. fejezet:
*Ügyfélportál és weboldal – Ubuntu Server 24.04, Docker, Nginx, Python (Flask)*).

## Mit tud

- **Céges weboldal**: rólunk, szolgáltatások, telephelyek, LogiNet 2030 projekt, csapat, kapcsolat.
- **Szállításkövetés**: az azonosító (pl. `LN-2030-0001`) alapján megmutatja a szállítmány állapotát,
  az előkészítés lépéseit és az eseményeket. Az adatok PostgreSQL adatbázisból jönnek.
- **Kapcsolat űrlap**: az üzenetek a Web3Forms szolgáltatáson keresztül e-mailben érkeznek a
  `nemethbence592@gmail.com` címre, és egy másolat az adatbázisba is bekerül
  (`contact_messages` tábla). Lásd lent: *E-mail küldés beállítása*.
- **/health végpont** a Zabbix monitorozáshoz és a Docker healthcheckhez.
- **Biztonság**: HTTPS (HTTP → HTTPS átirányítás), biztonsági fejlécek (CSP, HSTS, X-Frame-Options),
  kéréskorlátozás az API-n, bemenetellenőrzés, az adatbázis csak a belső Docker-hálózaton érhető el,
  az alkalmazás nem rootként fut.

Mintaszállítmányok: `LN-2030-0001` (úton), `LN-2030-0002` (csomagolás), `LN-2030-0003` (kézbesítve), `LN-2030-0004` (raktárban).

## Felépítés

```
loginet-web/
├── app/
│   ├── app.py              Flask alkalmazás (API, adatmodell, mintaadatok)
│   ├── requirements.txt
│   └── static/             weboldal (index.html, css, js, img, 404.html)
├── nginx/
│   ├── default.conf        reverse proxy + HTTPS
│   └── gen-cert.sh         önaláírt tanúsítvány készítése
├── Dockerfile
├── docker-compose.yml      nginx + web (Flask/gunicorn) + db (PostgreSQL)
└── .env.example
```

```
Internet ──► KI-FW (ASA, static PAT 443/80) ──► DMZ 10.10.0.210
                                                 ├─ nginx  :80/:443
                                                 ├─ web    :8000 (Flask + gunicorn)
                                                 └─ db     :5432 (PostgreSQL, csak belső Docker-hálózat)
```

## Gyors megtekintés (szerver nélkül)

Az `app/static/index.html` fájl böngészőben közvetlenül is megnyitható. Ilyenkor az oldal **demó módban**
fut: a szállításkövetés a beépített mintaadatokat mutatja. Az űrlap így is küld e-mailt (Web3Forms), ha van internet.

## Telepítés a DMZ szerverre (Ubuntu Server 24.04)

Hálózati beállítás a terv szerint: IP `10.10.0.210/28`, átjáró `10.10.0.209` (a tűzfal DMZ-interfésze),
IPv6 `2001:db8:a:70::5/64`.

1. Docker telepítése:
   ```bash
   sudo apt update
   sudo apt install -y docker.io docker-compose-v2 openssl
   sudo systemctl enable --now docker
   ```
2. A `loginet-web` mappa felmásolása a szerverre (pl. `scp -r loginet-web felhasznalo@10.10.0.210:~`), majd:
   ```bash
   cd ~/loginet-web
   cp .env.example .env
   nano .env                      # saját DB_PASSWORD (csak betűk és számok); ha már van .env, ez a két sor kihagyható
   sh nginx/gen-cert.sh           # önaláírt tanúsítvány
   sudo docker compose up -d --build
   ```
3. Ellenőrzés:
   ```bash
   sudo docker compose ps                         # mindhárom konténer "running / healthy"
   curl -k https://localhost/api/track/LN-2030-0001
   curl -k https://localhost/health
   ```
   Böngészőből: `https://10.10.0.210` (az önaláírt tanúsítvány miatt figyelmeztetést ad, ez laborban rendben van).

Leállítás: `sudo docker compose down` (az adatok a `pgdata` kötetben megmaradnak).

## E-mail küldés beállítása

Az űrlapot a látogató böngészője küldi el a [Web3Forms](https://web3forms.com) ingyenes szolgáltatásnak
(havi 250 üzenetig), amely e-mailben továbbítja a regisztrált címre. Jelszó és SMTP-fiók nem kell.
A levélre adott válasz közvetlenül az űrlap kitöltőjének megy.

1. A web3forms.com oldalon regisztrálj a `nemethbence592@gmail.com` címmel, és hozz létre egy űrlapot.
2. Kapsz egy **Access Key**-t (pl. `a1b2c3d4-...`).
3. Az `app/static/index.html` fájlban keresd meg ezt a sort, és cseréld ki a kulcsra:
   ```html
   data-web3forms-key="IDE_JON_A_WEB3FORMS_KULCS"
   ```
4. A szerveren: `sudo docker compose up -d --build` (újraépíti a web konténert az új fájllal).

Az Access Key nyilvános kulcs, nyugodtan lehet a HTML-ben: csak üzenetet lehet vele küldeni a regisztrált
címre, mást nem. A spam ellen egy rejtett „honeypot” mező véd.

Az Nginx CSP fejléce (`connect-src`) engedélyezi az `https://api.web3forms.com` címet, máskülönben a
böngésző letiltaná a küldést. Mivel a kérést a látogató böngészője küldi, a DMZ szervernek nem kell
kimennie az internetre.

Ha a szolgáltatás nem érhető el, az űrlap felajánlja, hogy a látogató a saját levelezőprogramjából küldje el
a kitöltött levelet erre a címre.

## Elérés az internetről (KI-FW, Cisco ASA)

A tűzfal külső /30-as hálózatán nincs szabad nyilvános cím, ezért a portált a tűzfal külső címén
(198.51.100.2) porttovábbítással (static PAT) publikáljuk:

```
object network DMZ-WEB-HTTPS
 host 10.10.0.210
 nat (dmz,outside) static interface service tcp https https
object network DMZ-WEB-HTTP
 host 10.10.0.210
 nat (dmz,outside) static interface service tcp www www
!
access-list OUTSIDE-IN extended permit tcp any host 10.10.0.210 eq https
access-list OUTSIDE-IN extended permit tcp any host 10.10.0.210 eq www
access-group OUTSIDE-IN in interface outside
```

> Packet Tracer ASA-ján a `service` kulcsszó nem mindig érhető el; ott a szimulációban elég a belső
> hálózatról tesztelni a `https://10.10.0.210` címet.

## Megjegyzés az adatbázisról

A terv a PostgreSQL-t a KI belső Linux szerverére teszi, a 3.10. fejezet viszont tiltja a DMZ-ből a belső
hálózat felé kezdeményezett forgalmat. Ezért a portál saját PostgreSQL konténert használ a DMZ szerveren,
amely csak a Docker belső hálózatán érhető el. Mentése a többi szerverhez hasonlóan éjszaka, például:

```bash
sudo docker compose exec -T db pg_dump -U loginet loginet > /backup/loginet_$(date +%F).sql
```

A dump fájlt a restic viszi tovább az LK telephelyi mentési célhelyre.

## Fejlesztés helyben (Docker nélkül)

```bash
cd app
python -m venv .venv
. .venv/bin/activate           # Windows: .venv\Scripts\activate
pip install Flask Flask-SQLAlchemy
python app.py                  # http://127.0.0.1:8000  (SQLite adatbázissal)
```

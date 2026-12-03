"""LogiNet céges weboldal és szállításkövető ügyfélportál (Flask).

Végpontok:
  GET  /                      – a weboldal (static/index.html)
  GET  /api/track/<kód>       – szállítmány állapota és eseményei (JSON)
  POST /api/contact           – kapcsolatfelvételi üzenet másolatának mentése (JSON)
  GET  /health                – állapotellenőrzés (Zabbix / Docker healthcheck)

Adatbázis: a DATABASE_URL környezeti változó (PostgreSQL a Docker-telepítésben),
ha nincs megadva, helyi SQLite fájl (instance/loginet.db).

E-mail: a kapcsolat űrlapot a böngésző küldi el a Web3Forms szolgáltatásnak (static/js/main.js),
a szerver csak egy másolatot ment az adatbázisba.
"""
import os
import re
from datetime import datetime, timedelta, timezone

from flask import Flask, jsonify, request
from flask_sqlalchemy import SQLAlchemy

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INSTANCE_DIR = os.path.join(BASE_DIR, "instance")
os.makedirs(INSTANCE_DIR, exist_ok=True)

app = Flask(__name__, static_folder="static", static_url_path="")
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get(
    "DATABASE_URL", "sqlite:///" + os.path.join(INSTANCE_DIR, "loginet.db")
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {"pool_pre_ping": True}
app.config["MAX_CONTENT_LENGTH"] = 16 * 1024  # 16 KB elég egy üzenethez
app.json.ensure_ascii = False

db = SQLAlchemy(app)

# A szállítmány életútjának lépései (sorrendben)
STEPS = [
    ("ROGZITVE", "Megrendelés rögzítve"),
    ("RAKTARBAN", "Raktárba érkezett"),
    ("CSOMAGOLAS", "Komissiózás és csomagolás"),
    ("UTON", "Úton"),
    ("KEZBESITVE", "Kézbesítve"),
]
STEP_INDEX = {key: i for i, (key, _) in enumerate(STEPS)}
STEP_LABEL = dict(STEPS)

CODE_RE = re.compile(r"^LN-\d{4}-\d{4}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(dt):
    return dt.isoformat(timespec="seconds") + "Z" if dt else None


# --------------------------------------------------------------------------- #
# Adatmodell
# --------------------------------------------------------------------------- #
class Shipment(db.Model):
    __tablename__ = "shipments"
    id = db.Column(db.Integer, primary_key=True)
    code = db.Column(db.String(20), unique=True, nullable=False, index=True)
    partner = db.Column(db.String(120), nullable=False)
    origin = db.Column(db.String(120), nullable=False)
    destination = db.Column(db.String(120), nullable=False)
    status = db.Column(db.String(20), nullable=False)
    eta = db.Column(db.DateTime)
    events = db.relationship("Event", backref="shipment", cascade="all, delete-orphan")

    def to_dict(self):
        events = sorted(self.events, key=lambda e: e.time, reverse=True)
        return {
            "code": self.code,
            "partner": self.partner,
            "origin": self.origin,
            "destination": self.destination,
            "status": self.status,
            "status_label": STEP_LABEL[self.status],
            "step": STEP_INDEX[self.status],
            "eta": iso(self.eta),
            "updated": iso(events[0].time) if events else None,
            "events": [
                {"time": iso(e.time), "location": e.location, "title": e.title}
                for e in events
            ],
        }


class Event(db.Model):
    __tablename__ = "shipment_events"
    id = db.Column(db.Integer, primary_key=True)
    shipment_id = db.Column(db.Integer, db.ForeignKey("shipments.id"), nullable=False)
    time = db.Column(db.DateTime, nullable=False)
    location = db.Column(db.String(120), nullable=False)
    title = db.Column(db.String(200), nullable=False)


class ContactMessage(db.Model):
    __tablename__ = "contact_messages"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(150), nullable=False)
    company = db.Column(db.String(150))
    message = db.Column(db.Text, nullable=False)
    created = db.Column(db.DateTime, nullable=False, default=utcnow)


# --------------------------------------------------------------------------- #
# Mintaadatok (első induláskor, ha az adatbázis üres)
# --------------------------------------------------------------------------- #
SEED = [
    {
        "code": "LN-2030-0001", "partner": "Példa Kereskedelmi Kft.",
        "origin": "Budapest Kelenföld (LK)", "destination": "Győr",
        "status": "UTON", "eta_h": 6,
        "events": [
            (30, "Ügyfélportál", "Megrendelés rögzítve"),
            (26, "Budapest Kelenföld (LK)", "Raktárba érkezett, bevételezve"),
            (20, "Budapest Kelenföld (LK)", "Komissiózás és csomagolás befejezve"),
            (3, "Budapest Kelenföld (LK)", "Kiszállításra átadva"),
            (1, "M1 autópálya, Tatabánya", "Úton a címzett felé"),
        ],
    },
    {
        "code": "LN-2030-0002", "partner": "Minta Ipari Zrt.",
        "origin": "Dunaújváros (RB)", "destination": "Szeged",
        "status": "CSOMAGOLAS", "eta_h": 30,
        "events": [
            (20, "Ügyfélportál", "Megrendelés rögzítve"),
            (14, "Dunaújváros (RB)", "Raktárba érkezett, bevételezve"),
            (2, "Dunaújváros (RB)", "Komissiózás és csomagolás folyamatban"),
        ],
    },
    {
        "code": "LN-2030-0003", "partner": "Teszt Bútor Kft.",
        "origin": "Budapest Kelenföld (LK)", "destination": "Debrecen",
        "status": "KEZBESITVE", "eta_h": -2,
        "events": [
            (72, "Ügyfélportál", "Megrendelés rögzítve"),
            (66, "Budapest Kelenföld (LK)", "Raktárba érkezett, bevételezve"),
            (50, "Budapest Kelenföld (LK)", "Komissiózás és csomagolás befejezve"),
            (30, "Budapest Kelenföld (LK)", "Kiszállításra átadva"),
            (3, "Debrecen", "Kézbesítve a címzettnek"),
        ],
    },
    {
        "code": "LN-2030-0004", "partner": "Demo Elektronika Bt.",
        "origin": "Budapest Kelenföld (LK)", "destination": "Pécs",
        "status": "RAKTARBAN", "eta_h": 48,
        "events": [
            (8, "Ügyfélportál", "Megrendelés rögzítve"),
            (2, "Budapest Kelenföld (LK)", "Raktárba érkezett, bevételezve"),
        ],
    },
]


def seed_database():
    if db.session.query(Shipment.id).first():
        return
    now = utcnow()
    for item in SEED:
        shipment = Shipment(
            code=item["code"], partner=item["partner"], origin=item["origin"],
            destination=item["destination"], status=item["status"],
            eta=now + timedelta(hours=item["eta_h"]),
        )
        for hours_ago, location, title in item["events"]:
            shipment.events.append(
                Event(time=now - timedelta(hours=hours_ago), location=location, title=title)
            )
        db.session.add(shipment)
    db.session.commit()


with app.app_context():
    db.create_all()
    seed_database()


# --------------------------------------------------------------------------- #
# Útvonalak
# --------------------------------------------------------------------------- #
@app.get("/")
def index():
    return app.send_static_file("index.html")


@app.get("/api/track/<code>")
def track(code):
    code = code.strip().upper()
    if not CODE_RE.match(code):
        return jsonify(error="Hibás azonosító. Formátum: LN-ÉÉÉÉ-SSSS"), 400
    shipment = Shipment.query.filter_by(code=code).first()
    if shipment is None:
        return jsonify(error="Nincs ilyen azonosítójú szállítmány."), 404
    return jsonify(shipment.to_dict())


@app.post("/api/contact")
def contact():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip()
    company = str(data.get("company", "")).strip()
    message = str(data.get("message", "")).strip()

    errors = []
    if not 2 <= len(name) <= 100:
        errors.append("Add meg a neved (2–100 karakter).")
    if not EMAIL_RE.match(email) or len(email) > 150:
        errors.append("Érvényes e-mail címet adj meg.")
    if len(company) > 150:
        errors.append("A cégnév legfeljebb 150 karakter lehet.")
    if not 10 <= len(message) <= 2000:
        errors.append("Az üzenet 10–2000 karakter legyen.")
    if errors:
        return jsonify(ok=False, errors=errors), 400

    db.session.add(ContactMessage(name=name, email=email, company=company or None, message=message))
    db.session.commit()
    return jsonify(ok=True, message="Üzenet mentve."), 201


@app.get("/health")
def health():
    try:
        db.session.execute(db.text("SELECT 1"))
        return jsonify(status="ok", database="ok")
    except Exception:  # noqa: BLE001 – a monitorozásnak csak az állapot kell
        return jsonify(status="error", database="unreachable"), 503


@app.errorhandler(404)
def not_found(_err):
    if request.path.startswith("/api/"):
        return jsonify(error="Nem található."), 404
    return app.send_static_file("404.html"), 404


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8000, debug=False)

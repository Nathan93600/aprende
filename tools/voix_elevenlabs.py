# -*- coding: utf-8 -*-
"""
Enregistre les nouveaux textes anglais et espagnols de ¡Aprende! avec ElevenLabs (tes voix sur mesure).

Lancement (dans un terminal, depuis le dossier du script) :   python voix_elevenlabs.py
Ensuite, lance comme d'habitude :                             python voix_google.py
  -> Google ne refait pas les fichiers ElevenLabs, complète ce qui manque et crée aprende-voix-nouvelles.zip.

La clé API ElevenLabs est lue, dans l'ordre : CLE_API ci-dessous, la variable d'environnement
ELEVENLABS_API_KEY, un fichier cle_elevenlabs.txt à côté du script (il survit aux mises à jour du
script), sinon elle est demandée au lancement (elle ne s'affiche pas et n'est enregistrée nulle part).
Ne pousse jamais ce fichier sur GitHub avec la clé dedans.

Seuls les textes nouveaux (marqués n:1 dans voix_textes.json) sont enregistrés. Le modèle Flash v2.5
coûte 0,5 crédit par caractère (Starter : environ 30 000 crédits par mois).
Le script vérifie les crédits restants avant de commencer, et reprend là où il s'est arrêté.
Aucune dépendance à installer : bibliothèque standard Python uniquement.
"""
import getpass, json, os, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

CLE_API = ""

# tes voix sur mesure (06/12/2026), dans l'ordre : homme 1, femme 1, homme 2 (plus grave), femme 2 (plus aiguë)
# les voix 2 servent au 2e personnage masculin / féminin des histoires
VOICES = {
    "en": ["csl4xYK5I1Os6ZAkBlWk", "khw8ZpFyrvy0IXVSWfW6", "hKx14Xh8G2PCzE4PnGfH", "N7BB711HOkCgjuoHTyfq",   # américains
           "ZLK4i6tJmVyWQ0bInJx7"],   # n° 4 : ta voix clonée (Nathan Sandja), pour lire tes textes oraux
    "es": ["Np4oHsZfcJtIS3aa3ln5", "uKg7nkx7y1zdQVQYlWdn", "ZKM2oc36ZYxyIAVrtDgX", "nfK1GIUmnWTcY9p1mJTh"],   # Espagne
}
MODEL = "eleven_flash_v2_5"
COST_PER_CHAR = 0.5
# ta voix clonée sonne beaucoup mieux en anglais avec Eleven v4 (langue forcée sur l'anglais)
MODEL_FOR = {("en", 4): ("eleven_v4", 1.0)}


def model_of(j):
    return MODEL_FOR.get((j["l"], j["v"]), (MODEL, COST_PER_CHAR))
FORMAT = "mp3_44100_128"
WORKERS = 2          # le plan gratuit accepte 2 requêtes en même temps
# voix_google.py saute un texte quand etat.json porte le nom de sa voix Google : on l'y inscrit
# pour qu'il garde les fichiers ElevenLabs (sans avoir à modifier ta copie de voix_google.py)
GOOGLE_NAMES = {
    "en": ["en-US-Chirp3-HD-Puck", "en-US-Chirp3-HD-Aoede", "en-US-Chirp3-HD-Charon", "en-US-Chirp3-HD-Kore",
           "ElevenLabs-Nathan"],   # pas d'équivalent Google : voix_google.py ignore ce numéro
    "es": ["es-ES-Chirp3-HD-Achird", "es-ES-Chirp3-HD-Aoede", "es-ES-Chirp3-HD-Charon", "es-ES-Chirp3-HD-Kore"],
}

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "aprende-voix")
STATE = os.path.join(OUT, "etat.json")
STATE_EL = os.path.join(OUT, "etat_elevenlabs.json")
LIST_URL = "https://nathan93600.github.io/aprende/tools/voix_textes.json"
API = os.environ.get("ELEVEN_BASE", "https://api.elevenlabs.io/v1/")


def http(url, key, data=None):
    body = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(url, data=body, method="POST" if body else "GET",
                                 headers={"Content-Type": "application/json", "xi-api-key": key})
    with urllib.request.urlopen(req, timeout=90) as r:
        return r.read()


def err_text(e):
    if isinstance(e, urllib.error.HTTPError):
        try:
            return f"HTTP {e.code} : {e.read().decode('utf-8', 'replace')[:300]}"
        except Exception:
            return f"HTTP {e.code}"
    return str(e)


def load_jobs():
    try:
        print("Téléchargement de la liste des textes…")
        with urllib.request.urlopen(LIST_URL, timeout=60) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:
        p = os.path.join(HERE, "voix_textes.json")
        if os.path.exists(p):
            print(f"Liste en ligne indisponible ({e}) : copie locale utilisée.")
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        raise


def tag(j):
    return f"{model_of(j)[0]}:{VOICES[j['l']][j['v']]}"


def read(p):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def save(state, state_el):
    for p, d in ((STATE, state), (STATE_EL, state_el)):
        with open(p, "w", encoding="utf-8") as f:
            json.dump(d, f)


def synth(key, job):
    url = f"{API}text-to-speech/{VOICES[job['l']][job['v']]}?output_format={FORMAT}"
    payload = {"text": job["s"], "model_id": model_of(job)[0], "language_code": job["l"],
               "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "speed": 1.0}}
    wait = 2
    for attempt in range(7):
        try:
            audio = http(url, key, payload)
            if len(audio) < 300:
                raise RuntimeError("audio vide")
            return audio
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < 6:
                time.sleep(wait); wait = min(wait * 2, 60); continue
            raise RuntimeError(err_text(e))
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt < 6:
                time.sleep(wait); wait = min(wait * 2, 60); continue
            raise RuntimeError(str(e))


def main():
    if any(v.startswith("__") for vs in VOICES.values() for v in vs):
        print("Les identifiants des voix ne sont pas renseignés, arrêt."); return
    jobs = [j for j in load_jobs() if j.get("n") and j["l"] in VOICES]
    for l in VOICES:
        os.makedirs(os.path.join(OUT, l), exist_ok=True)
    state, state_el = read(STATE), read(STATE_EL)

    def path(j):
        return os.path.join(OUT, j["l"], j["id"] + ".mp3")

    todo = [j for j in jobs if not (state_el.get(j["l"] + "/" + j["id"]) == tag(j) and os.path.exists(path(j)))]
    chars = sum(len(j["s"]) for j in todo)
    cost = int(sum(len(j["s"]) * model_of(j)[1] for j in todo)) + 1
    print(f"{len(jobs)} nouveaux textes (anglais et espagnol), {len(jobs) - len(todo)} déjà faits, {len(todo)} à générer "
          f"({chars} caractères, environ {cost} crédits).")
    if not todo:
        print("Rien à faire. Lance maintenant : python voix_google.py"); return

    fichier = os.path.join(HERE, "cle_elevenlabs.txt")
    key = (CLE_API.strip() or os.environ.get("ELEVENLABS_API_KEY")
           or (open(fichier, encoding="utf-8").read().strip() if os.path.exists(fichier) else "")
           or getpass.getpass("Clé API ElevenLabs : ").strip())
    if not key:
        print("Pas de clé, arrêt."); return

    try:
        sub = json.loads(http(API + "user/subscription", key))
        left = sub["character_limit"] - sub["character_count"]
    except Exception as e:
        print("ERREUR (clé refusée ?) :", err_text(e)); return
    print(f"Crédits restants ce mois-ci : {left}")
    if left < cost:
        print(f"Pas assez de crédits ({cost} nécessaires). Rien n'a été généré : garde les voix Google "
              "(python voix_google.py) ou attends la remise à zéro mensuelle."); return

    lock = threading.Lock()
    count = [0, 0]
    errors = []

    def work(j):
        try:
            audio = synth(key, j)
            with open(path(j), "wb") as f:
                f.write(audio)
            with lock:
                state_el[j["l"] + "/" + j["id"]] = tag(j)
                state[j["l"] + "/" + j["id"]] = GOOGLE_NAMES[j["l"]][j["v"]]
                count[0] += 1
                if count[0] % 25 == 0:
                    save(state, state_el)
                    print(f"  {count[0]} / {len(todo)}")
        except Exception as e:
            with lock:
                count[1] += 1
                errors.append((j["k"], str(e)))
                if count[1] <= 5:
                    print(f"  ERREUR « {j['k'][:50]} » : {e}")

    work(todo[0])
    if count[1]:
        print("Le premier essai a échoué, arrêt."); return
    with ThreadPoolExecutor(WORKERS) as ex:
        list(ex.map(work, todo[1:]))
    save(state, state_el)
    print(f"\nGénérés : {count[0]}   Erreurs : {count[1]}")
    if errors:
        print("Relance le script pour refaire uniquement les textes en erreur."); return
    print("Terminé. Lance maintenant : python voix_google.py  (il crée le zip)")


if __name__ == "__main__":
    main()

"""testmaker.json se case/spacing/punctuation-insensitive chapter/topic lookup.

Import + paste + merge + custom sab `importer.import_files` se guzarte hain,
toh wahan har question ke chapter/topic ko testmaker.json ke exact spelling
me badal dete hain. Available Tests screen pe "yeh topic syllabus me nahi hai"
ki warning bhi yahin se aati hai.
"""
import re
import threading

import config
from core.storage import read_json

# Punctuation hatao — sirf word chars + math symbols (+, #, &, /, -) rakho.
_PUNCT_RE = re.compile(r"[^\w\s+#&/\-]")
_WS_RE = re.compile(r"\s+")


def _key(s):
    """Comparison key: lowercase, whitespace collapse, punctuation strip."""
    if not isinstance(s, str):
        return ""
    s = s.strip().lower()
    s = _PUNCT_RE.sub("", s)
    s = _WS_RE.sub(" ", s).strip()
    return s


class SyllabusIndex:
    """testmaker.json se bana lookup index.

    Lookup chains (subject -> chapter -> topic):
      chapter: (subj, chapter) exact-scope -> global chapter fallback
      topic:   (subj, chapter, topic) -> (subj, topic) -> global topic
    Har lookup `_key()` normalized hoti hai; value canonical spelling hoti hai.
    """

    def __init__(self, syl):
        self.subjects = {}            # key -> canonical name
        self.chapters = {}            # (sk, ck) -> cname
        self.chapters_global = {}     # ck -> cname
        self.topics = {}              # (sk, ck, tk) -> tname
        self.topics_in_subject = {}   # (sk, tk) -> tname
        self.topics_global = {}       # tk -> tname
        for s in (syl if isinstance(syl, list) else []):
            if not isinstance(s, dict):
                continue
            sname = s.get("name")
            if not isinstance(sname, str) or not sname.strip():
                continue
            sname = sname.strip()
            sk = _key(sname)
            if sk and sk not in self.subjects:
                self.subjects[sk] = sname
            for ch in (s.get("chapters") or []):
                if not isinstance(ch, dict):
                    continue
                cname = ch.get("name")
                if not isinstance(cname, str) or not cname.strip():
                    continue
                cname = cname.strip()
                ck = _key(cname)
                if not ck:
                    continue
                if sk:
                    self.chapters.setdefault((sk, ck), cname)
                self.chapters_global.setdefault(ck, cname)
                for tp in (ch.get("topics") or []):
                    if not isinstance(tp, str) or not tp.strip():
                        continue
                    tname = tp.strip()
                    tk = _key(tname)
                    if not tk:
                        continue
                    if sk and ck:
                        self.topics.setdefault((sk, ck, tk), tname)
                    if sk:
                        self.topics_in_subject.setdefault((sk, tk), tname)
                    self.topics_global.setdefault(tk, tname)

    def has_any(self):
        return bool(self.subjects)

    def canonical_chapter(self, subject, chapter):
        sk, ck = _key(subject), _key(chapter)
        if not ck:
            return None
        if sk:
            hit = self.chapters.get((sk, ck))
            if hit:
                return hit
        return self.chapters_global.get(ck)

    def canonical_topic(self, subject, chapter, topic):
        sk, ck, tk = _key(subject), _key(chapter), _key(topic)
        if not tk:
            return None
        if sk and ck:
            hit = self.topics.get((sk, ck, tk))
            if hit:
                return hit
        if sk:
            hit = self.topics_in_subject.get((sk, tk))
            if hit:
                return hit
        return self.topics_global.get(tk)

    # ---- per-question ----

    def normalise_question(self, q, subject=""):
        """Question dict me chapter/topic canonical spelling me badlo.
        Returns (q_or_new, changed). Original dict mutate nahi hota."""
        if not isinstance(q, dict):
            return q, False
        ch = q.get("chapter")
        tp = q.get("topic")
        new_ch, new_tp = ch, tp
        changed = False
        if isinstance(ch, str) and ch.strip():
            canon = self.canonical_chapter(subject, ch)
            if canon and canon != ch:
                new_ch = canon
                changed = True
        if isinstance(tp, str) and tp.strip():
            canon = self.canonical_topic(
                subject,
                new_ch if isinstance(new_ch, str) else "",
                tp,
            )
            if canon and canon != tp:
                new_tp = canon
                changed = True
        if not changed:
            return q, False
        out = dict(q)
        if new_ch is not ch:
            out["chapter"] = new_ch
        if new_tp is not tp:
            out["topic"] = new_tp
        return out, True

    # ---- per-test warnings (feature 2) ----

    def warnings_for_test(self, test):
        """Returns list of warning strings for chapters/topics jo testmaker.json
        me nahi hain. Empty syllabus par kuch return nahi karta."""
        if not self.subjects:
            return []
        out = []
        seen_ch = set()
        seen_tp = set()
        for sname, qs in (test.get("subjects") or {}).items():
            if not isinstance(qs, list):
                continue
            for q in qs:
                if not isinstance(q, dict):
                    continue
                ch = q.get("chapter")
                tp = q.get("topic")
                ch = ch.strip() if isinstance(ch, str) else ""
                tp = tp.strip() if isinstance(tp, str) else ""
                if ch:
                    canon_ch = self.canonical_chapter(sname, ch)
                    if not canon_ch:
                        key = ("ch", _key(sname), _key(ch))
                        if key not in seen_ch:
                            seen_ch.add(key)
                            out.append(
                                f"Chapter '{ch}' syllabus me nahi hai (typo ya extra)"
                            )
                        continue
                    if tp:
                        canon_tp = self.canonical_topic(sname, canon_ch, tp)
                        if not canon_tp:
                            key = ("tp", _key(sname), _key(canon_ch), _key(tp))
                            if key not in seen_tp:
                                seen_tp.add(key)
                                out.append(
                                    f"Topic '{tp}' (chapter '{canon_ch}') "
                                    f"syllabus me nahi hai (typo ya extra)"
                                )
                elif tp:
                    canon_tp = self.canonical_topic(sname, "", tp)
                    if not canon_tp:
                        key = ("tp", _key(sname), "", _key(tp))
                        if key not in seen_tp:
                            seen_tp.add(key)
                            out.append(f"Topic '{tp}' syllabus me nahi hai")
        return out


# ---- cached loader ----
_cache_lock = threading.Lock()
_cache = {"mtime": None, "idx": None}


def get_index():
    """testmaker.json se index banao. File mtime badla -> reload."""
    try:
        mtime = config.TESTMAKER_FILE.stat().st_mtime
    except OSError:
        return SyllabusIndex([])
    with _cache_lock:
        if _cache["mtime"] == mtime and _cache["idx"] is not None:
            return _cache["idx"]
    try:
        doc = read_json(config.TESTMAKER_FILE)
    except Exception:
        doc = {}
    syl = doc.get("syl") if isinstance(doc, dict) else None
    idx = SyllabusIndex(syl or [])
    with _cache_lock:
        _cache["mtime"] = mtime
        _cache["idx"] = idx
    return idx


def normalise_question(q, subject=""):
    return get_index().normalise_question(q, subject)


def warnings_for_test(test):
    return get_index().warnings_for_test(test)
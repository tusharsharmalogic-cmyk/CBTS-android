"""GET/PUT /api/testmaker — Test Maker (prompt builder) ka saara data.

Pehle ye browser ke localStorage (key 'tpb1') me tha. Ab device storage me
data/testmaker.json file me save hota hai.
"""
from flask import Blueprint, jsonify, request

import config
from core.storage import read_json, write_json_atomic

bp = Blueprint("testmaker", __name__, url_prefix="/api/testmaker")

_MAX_BYTES = 5 * 1024 * 1024


@bp.get("")
def get_testmaker():
    if not config.TESTMAKER_FILE.exists():
        return jsonify({})
    try:
        d = read_json(config.TESTMAKER_FILE)
        return jsonify(d if isinstance(d, dict) else {})
    except Exception:
        return jsonify({})


@bp.put("")
def put_testmaker():
    if request.content_length and request.content_length > _MAX_BYTES:
        return jsonify(error="data bahut bada hai"), 413
    body = request.get_json(silent=True, force=True)
    if not isinstance(body, dict) or not isinstance(body.get("syl"), list):
        return jsonify(error="invalid data: 'syl' list chahiye"), 422
    write_json_atomic(config.TESTMAKER_FILE, body)
    return jsonify(ok=True)
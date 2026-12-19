"""
Flask backend for the Ames house price predictor.

Loads the saved Random Forest (training it first if model.joblib is missing)
and serves the one-page frontend plus a small JSON API.

Run:  python app.py   then open http://127.0.0.1:5000
"""
import json
from pathlib import Path

import joblib
import pandas as pd
from flask import Flask, jsonify, request, send_from_directory

import train_model

HERE = Path(__file__).resolve().parent
FRONTEND_DIR = HERE.parent / "frontend"

if not train_model.MODEL_PATH.exists():
    train_model.train()

MODEL = joblib.load(train_model.MODEL_PATH)
METRICS = json.loads(train_model.METRICS_PATH.read_text())
FEATURES = METRICS['features']

# Allowed range for each input, roughly the range seen in the Ames data.
# The frontend sends keys in snake_case; these map them to model columns.
FIELDS = {
    'lot_area':       ('Lot Area',       500, 250000),
    'overall_qual':   ('Overall Qual',     1, 10),
    'overall_cond':   ('Overall Cond',     1, 10),
    'year_built':     ('Year Built',    1850, 2010),
    'year_remod':     ('Year Remod/Add', 1850, 2010),
    'exter_qual':     ('Exter Qual',       1, 5),
    'bsmt_qual':      ('Bsmt Qual',        0, 5),
    'total_bsmt_sf':  ('Total Bsmt SF',    0, 6500),
    'gr_liv_area':    ('Gr Liv Area',    300, 6000),
    'full_bath':      ('Full Bath',        0, 4),
    'half_bath':      ('Half Bath',        0, 2),
    'bedrooms':       ('Bedroom AbvGr',    0, 8),
    'total_rooms':    ('TotRms AbvGrd',    2, 15),
    'kitchen_qual':   ('Kitchen Qual',     1, 5),
    'garage_cars':    ('Garage Cars',      0, 5),
    'garage_area':    ('Garage Area',      0, 1500),
    'fireplaces':     ('Fireplaces',       0, 4),
    'wood_deck_sf':   ('Wood Deck SF',     0, 1500),
    'open_porch_sf':  ('Open Porch SF',    0, 800),
}

app = Flask(__name__, static_folder=None)


@app.after_request
def allow_cors(resp):
    # Lets the frontend call the API even if index.html is opened directly.
    resp.headers['Access-Control-Allow-Origin'] = '*'
    resp.headers['Access-Control-Allow-Headers'] = 'Content-Type'
    resp.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    return resp


def validate(data):
    """Return (row, errors). row is a dict keyed by model column name."""
    row, errors = {}, {}
    for key, (column, low, high) in FIELDS.items():
        value = data.get(key)
        try:
            value = float(value)
        except (TypeError, ValueError):
            errors[key] = 'Required'
            continue
        if not low <= value <= high:
            errors[key] = f'Must be between {low} and {high}'
            continue
        row[column] = value

    if not errors:
        if row['Year Remod/Add'] < row['Year Built']:
            errors['year_remod'] = 'Cannot be before the year built'
        if row['Bedroom AbvGr'] >= row['TotRms AbvGrd']:
            errors['total_rooms'] = 'Must be more than the number of bedrooms'
    return row, errors


@app.get('/api/model')
def model_info():
    return jsonify({
        'model': 'Random Forest Regressor',
        'dataset': 'Ames, Iowa housing sales (2006-2010)',
        'mae': round(METRICS['mae']),
        'rmse': round(METRICS['rmse']),
        'r2': round(METRICS['r2'], 3),
    })


@app.route('/api/predict', methods=['POST', 'OPTIONS'])
def predict():
    if request.method == 'OPTIONS':
        return '', 204

    data = request.get_json(silent=True) or {}
    row, errors = validate(data)
    if errors:
        return jsonify({'errors': errors}), 400

    X = pd.DataFrame([row], columns=FEATURES)
    price = float(MODEL.predict(X)[0])
    mae = METRICS['mae']
    return jsonify({
        'price': round(price),
        'low': round(price - mae),
        'high': round(price + mae),
        'overall_qual_used': row['Overall Qual'],
    })


@app.get('/')
def index():
    return send_from_directory(FRONTEND_DIR, 'index.html')


@app.get('/<path:filename>')
def static_files(filename):
    return send_from_directory(FRONTEND_DIR, filename)


if __name__ == '__main__':
    app.run(debug=True)

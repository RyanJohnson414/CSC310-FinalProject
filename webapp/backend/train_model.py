"""
Rebuilds the Random Forest from Final1_Ames.ipynb and saves it to disk.

Every step below matches the notebook: same columns, same cleaning,
same 80/20 split with random_state=42, and the same model settings.
Because the seeds match, this produces the same trained model.

Run:  python train_model.py
"""
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

HERE = Path(__file__).resolve().parent
DATA_PATH = HERE.parent.parent / "datasets" / "AmesHousing.csv"
MODEL_PATH = HERE / "model.joblib"
METRICS_PATH = HERE / "metrics.json"

# Columns kept in the notebook (before the extra ones were dropped)
SELECTED = [
    'MS SubClass', 'MS Zoning', 'Lot Area', 'Lot Shape', 'Neighborhood',
    'Bldg Type', 'House Style', 'Overall Qual', 'Overall Cond', 'Year Built',
    'Year Remod/Add', 'Mas Vnr Area', 'Exter Qual', 'Foundation', 'Bsmt Qual',
    'BsmtFin SF 1', 'Total Bsmt SF', '1st Flr SF', '2nd Flr SF', 'Gr Liv Area',
    'Full Bath', 'Half Bath', 'Bedroom AbvGr', 'TotRms AbvGrd', 'Kitchen Qual',
    'Garage Type', 'Garage Cars', 'Garage Area', 'Fireplaces', 'Wood Deck SF',
    'Open Porch SF', 'SalePrice',
]

DROP_EXTRA = [
    'MS SubClass', 'MS Zoning', 'Garage Type', 'Lot Shape', 'Foundation',
    'Neighborhood', 'Bldg Type', 'House Style', 'Mas Vnr Area', 'BsmtFin SF 1',
    '1st Flr SF', '2nd Flr SF',
]

QUALITY_MAP = {'Po': 1, 'Fa': 2, 'TA': 3, 'Gd': 4, 'Ex': 5}
QUALITY_COLUMNS = ['Exter Qual', 'Bsmt Qual', 'Kitchen Qual']


def load_clean_data():
    df = pd.read_csv(DATA_PATH)
    df = df[SELECTED].drop(columns=DROP_EXTRA)

    for col in QUALITY_COLUMNS:
        df[col] = df[col].map(QUALITY_MAP)

    df['Bsmt Qual'] = df['Bsmt Qual'].fillna(0).astype(int)
    df['Garage Area'] = df['Garage Area'].fillna(0).astype(int)
    df['Garage Cars'] = df['Garage Cars'].fillna(0).astype(int)
    df['Total Bsmt SF'] = df['Total Bsmt SF'].fillna(0).astype(float)
    return df


def train():
    df = load_clean_data()
    X = df.drop('SalePrice', axis=1)
    y = df['SalePrice']

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    model = RandomForestRegressor(
        n_estimators=300,
        max_depth=15,
        min_samples_split=5,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    pred = model.predict(X_test)
    mse = mean_squared_error(y_test, pred)
    metrics = {
        'mae': float(mean_absolute_error(y_test, pred)),
        'rmse': float(np.sqrt(mse)),
        'r2': float(r2_score(y_test, pred)),
        'features': list(X.columns),
        'train_rows': int(len(X_train)),
        'test_rows': int(len(X_test)),
    }

    joblib.dump(model, MODEL_PATH)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2))
    return model, metrics


if __name__ == '__main__':
    _, m = train()
    print(f"Saved model to {MODEL_PATH.name}")
    print(f"MAE:  {m['mae']:,.2f}")
    print(f"RMSE: {m['rmse']:,.2f}")
    print(f"R2:   {m['r2']:.4f}")

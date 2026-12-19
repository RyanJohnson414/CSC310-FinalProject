# Ames House Price Estimator

A one-page web app that predicts a house's sale price with the Random Forest
from `Final1_Ames.ipynb` (R² 0.908, MAE about $16,266 on the test set).

## Run it

From the `webapp` folder:

```
python -m venv .venv
.venv\Scripts\python -m pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\python app.py
```

Then open http://127.0.0.1:5000

## Files

- `backend/train_model.py`: rebuilds the notebook's Random Forest using the same
  columns, cleaning, split (80/20, `random_state=42`) and settings, then saves
  it to `model.joblib`. `app.py` runs it on its own if the model file is missing.
- `backend/app.py`: Flask server. `GET /api/model` returns model scores,
  and `POST /api/predict` takes the house features and returns a price.
- `frontend/`: plain HTML, CSS and JS. Interior quality (`Overall Qual`) is
  the average of the 1–10 ratings given to each room.

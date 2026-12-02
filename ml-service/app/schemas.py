from typing import Any, Literal
from pydantic import BaseModel, Field

class ReviewedSample(BaseModel):
    features: dict[str, float]
    label: Literal[0, 1]
    simulated: bool = False
    vessel: str = ""


class TrainRequest(BaseModel):
    sample_count: int = Field(default=800, ge=100, le=5000)
    seed: int = 1701
    samples: list[ReviewedSample] | None = None

class PredictRequest(BaseModel):
    model_id: str = Field(pattern=r"^[A-Za-z0-9_-]+$", max_length=100)
    features: dict[str, float]
    sequence: list[list[float]] | None = None

class PredictionResponse(BaseModel):
    model_id: str
    module: str
    probability: float = Field(ge=0, le=1)
    classification: str
    threshold: float
    algorithm: str
    explanation: dict[str, Any]

from fastapi import BackgroundTasks, UploadFile
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ValidationError

from app.services import email as notifications
from app.services import storage


def queue_emails(background: BackgroundTasks, emails) -> None:
    for message in emails:
        background.add_task(notifications.deliver, message)


def parse_form(model: type[BaseModel], data: dict) -> BaseModel:
    """Validate multipart fields with the same Pydantic rules (and 422 envelope) as JSON bodies."""
    try:
        return model.model_validate({k: v for k, v in data.items() if v is not None})
    except ValidationError as exc:
        raise RequestValidationError(
            [{"loc": ("body", *e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
        ) from None


async def optional_image(upload: UploadFile | None) -> storage.ValidatedImage | None:
    if upload is None or not upload.filename and upload.size in (None, 0):
        return None
    return await storage.read_validated_image(upload)

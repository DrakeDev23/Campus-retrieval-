import asyncio
from concurrent.futures import ThreadPoolExecutor

from fastapi import BackgroundTasks, UploadFile
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.services import email as notifications
from app.services import storage

# E-mail has its own few threads. A slow or unreachable provider (several attempts, seconds each) then delays other
# e-mails, not the worker threads that answer requests.
_email_threads = ThreadPoolExecutor(max_workers=4, thread_name_prefix="email")


async def _deliver(message) -> None:
    await asyncio.get_running_loop().run_in_executor(_email_threads, notifications.deliver, message)


def queue_emails(background: BackgroundTasks, emails, db: Session) -> None:
    """Send `emails` after the response. The request's session is closed first: it would otherwise keep its database
    connection until the last e-mail is out."""
    if not emails:
        return
    background.add_task(db.close)
    for message in emails:
        background.add_task(_deliver, message)


def parse_form(model: type[BaseModel], data: dict) -> BaseModel:
    """Validate multipart fields with the same Pydantic rules (and 422 envelope) as JSON bodies."""
    try:
        return model.model_validate({k: v for k, v in data.items() if v is not None})
    except ValidationError as exc:
        raise RequestValidationError(
            [{"loc": ("body", *e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
        ) from None


def optional_image(upload: UploadFile | None) -> storage.ValidatedImage | None:
    if upload is None or not upload.filename and upload.size in (None, 0):
        return None
    return storage.read_validated_image(upload)

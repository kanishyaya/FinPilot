from pydantic import BaseModel


class GmailStatusResponse(BaseModel):
    connected: bool
    email: str | None = None


class GmailAuthUrlResponse(BaseModel):
    auth_url: str


class GmailAttachmentSchema(BaseModel):
    attachment_id: str
    filename: str
    mime_type: str
    size: int
    supported: bool


class GmailMessageSchema(BaseModel):
    id: str
    thread_id: str | None = None
    sender: str
    subject: str
    date: str
    snippet: str = ""
    attachments: list[GmailAttachmentSchema] = []


class GmailMessageListResponse(BaseModel):
    messages: list[GmailMessageSchema]
    next_page_token: str | None = None


class GmailAttachmentImportRequest(BaseModel):
    filename: str
    mime_type: str

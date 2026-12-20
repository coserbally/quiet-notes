// Email binding types extracted from wrangler types (workerd 1.20261203).
interface EmailSendResult {
  messageId: string;
}

interface EmailMessage {
  readonly from: string;

  readonly to: string;

  readonly raw: ReadableStream<Uint8Array>;
}

type EmailAttachment =
  | {
      disposition: 'inline';
      contentId: string;
      filename: string;
      type: string;
      content: string | ArrayBuffer | ArrayBufferView;
    }
  | {
      disposition: 'attachment';
      contentId?: undefined;
      filename: string;
      type: string;
      content: string | ArrayBuffer | ArrayBufferView;
    };

interface EmailAddress {
  name: string;
  email: string;
}

type EmailDestinations = {
  to?: string | EmailAddress | (string | EmailAddress)[];
  cc?: string | EmailAddress | (string | EmailAddress)[];
  bcc?: string | EmailAddress | (string | EmailAddress)[];
} & (
  | {
      to: string | EmailAddress | (string | EmailAddress)[];
    }
  | {
      cc: string | EmailAddress | (string | EmailAddress)[];
    }
  | {
      bcc: string | EmailAddress | (string | EmailAddress)[];
    }
);

interface EmailReplyMessageBuilder {
  from: string | EmailAddress;
  subject: string;
  replyTo?: string | EmailAddress;
  headers?: Record<string, string>;
  text?: string;
  html?: string;
  attachments?: EmailAttachment[];
}

type EmailMessageBuilder = EmailReplyMessageBuilder & EmailDestinations;

export interface SendEmail {
  send(message: EmailMessage): Promise<EmailSendResult>;
  send(builder: EmailMessageBuilder): Promise<EmailSendResult>;
}

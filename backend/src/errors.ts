// 클라이언트에게 알려줄 수 있는 에러. REST(http/errorHandler.ts)와 소켓(socket/roomHandlers.ts)이 같은 code를 쓴다.
export class RoomError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

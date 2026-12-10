import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import ChatBubble from "./ChatBubble";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("ChatBubble", () => {
  it("affiche le nouveau message, ouvre le chat au clic puis disparaît", async () => {
    const onOpen = vi.fn();
    const { rerender } = render(<ChatBubble message={null} onOpen={onOpen} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<ChatBubble message={{ id: 1, author: "Bob", text: "Salut" }} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button"));
    expect(onOpen).toHaveBeenCalled();

    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

import React from "react";
import { Box } from "@mui/material";
import { useLocation } from "react-router-dom";
import { AppShell } from "./shell/AppShell";
import { DocChatWidget } from "./docChat";
import { BezChatWidget } from "./bezChat";
import { SuperBeeChatWidget } from "./superBeeChat";

interface Props {
  pageTitle?: string;
  children: React.ReactNode;
}

export const Wrapper: React.FC<Props> = (props) => {
  const params = new URLSearchParams(useLocation().search);

  const showHeader = params.get("hideHeader") !== "true";

  const page = <Box sx={{ width: "100%" }}>{props.children}</Box>;
  return (
    <>
      {/* Flock & Fund: the side menu and top bar (shell/AppShell) replace B1's top-bar-only header. */}
      {showHeader ? <AppShell>{page}</AppShell> : page}
      {showHeader && (
        process.env.REACT_APP_CHAT_MODE === "superbee" ? <SuperBeeChatWidget />
          : process.env.REACT_APP_CHAT_MODE === "bez" ? <BezChatWidget />
            : process.env.REACT_APP_CHAT_MODE === "standard" ? <DocChatWidget />
              : null
      )}
    </>
  );
};

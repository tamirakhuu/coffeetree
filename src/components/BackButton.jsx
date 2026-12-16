import { ChevronLeft } from "lucide-react";
import { backBtnStyle } from "../theme.js";
import React from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { branchFromPath, BRANCH_ROOTS } from "../routing.js";

export function BackButton({ onClick, style }) {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else if (onClick) onClick();
    else navigate(BRANCH_ROOTS[branchFromPath(location.pathname)]);
  };
  return <button onClick={goBack} style={{ ...backBtnStyle, ...style }}><ChevronLeft size={15} /> Буцах</button>;
}

import { Router } from "express";
import { registerUser } from "../../controllers/auth/user.controller.js";
import { login, refresh, logout } from "../../controllers/auth/auth.controller.ts";

const router = Router();

router.post('/register', registerUser);
router.post('/login', login);
router.post('/refresh', refresh);
router.post('/logout', logout);

export default router;

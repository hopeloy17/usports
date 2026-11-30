import { Router } from "express";
import { getRequestUserId } from "../auth/requestUser";
import { getUserProfile, getUserProfileSports, removeUserProfileSport, saveUserProfileSport, updateUserProfile, updateUserProfilePhoto } from "../services/profileService";

// Like eventRoutes: routes only translate HTTP into service calls. The profile rules live
// in the profile service, and the error handler in app.ts turns its errors into status codes.
// There is no :id in these paths: a user always reads and edits their own profile.
const router = Router();

// GET /api/profile -> the signed-in student's profile (who they are comes from their sign-in token)
router.get("/", async (request, response) => {
  response.status(200).json(await getUserProfile(await getRequestUserId(request)));
});

// PUT /api/profile -> update name, bio, and/or classYear, returning the updated profile
router.put("/", async (request, response) => {
  response.status(200).json(await updateUserProfile(await getRequestUserId(request), request.body));
});

// PUT /api/profile/photo -> save a new profile photo ({ photo: "<base64 JPEG>" }) and return
// the updated profile with the photo's new address
router.put("/photo", async (request, response) => {
  const userId = await getRequestUserId(request);
  response.status(200).json(await updateUserProfilePhoto(userId, request.body));
});

// Returns all sports and proficiency levels on the signed-in user's profile
router.get("/sports", async (request, response) => {
  const userId = await getRequestUserId(request);
  response.status(200).json(await getUserProfileSports(userId));
});

// Adds or updates a sport and proficiency level on the signed-in user's profile
router.put("/sports", async (request, response) => {
  const userId = await getRequestUserId(request);
  response.status(200).json(await saveUserProfileSport(userId, request.body));
});

// Removes a sport from the signed-in user's profile
router.delete("/sports/:sportId", async (request, response) => {
  const userId = await getRequestUserId(request);
  await removeUserProfileSport(userId, Number(request.params.sportId));
  response.status(204).send();
});

export default router;

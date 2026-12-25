# explainer-worker

- The explainer worker saves each finished picture, narration track or clip into its own scene (save_scene → save_explainer_scene); whole-list saves are merged by the bridge and never drop stored keys, and a lease is lost only by takeover, so a restart or older copy cannot erase finished work.

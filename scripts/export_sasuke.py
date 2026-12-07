import math
import os
import bpy
from mathutils import Euler, Quaternion, Vector

OUTPUT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "public", "models", "sasuke.glb")
)
os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)


def fix_materials_for_gltf():
    """Connect Principled BSDF directly to Material Output for clean glTF PBR export."""
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if not bsdf or not out:
            continue

        # Preserve slight stylized clarity on dark hair/pants and sparkle on eyes
        if "Eye sparkle" in mat.name:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (1.0, 0.98, 0.95, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 1.5
        elif "Clan crest" in mat.name and "vermilion" in mat.name:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (0.45, 0.06, 0.04, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 0.25

        # Remove existing surface links and connect Principled BSDF -> Output
        for link in list(nt.links):
            if link.to_node == out and link.to_socket.name == "Surface":
                nt.links.remove(link)
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])


def optimize_meshes(arm_obj):
    """Apply non-armature modifiers, lightly decimate ultra-dense cloth parts, and join into 1 SkinnedMesh."""
    # Remove cameras and lights so only character & rig export
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT", "EMPTY"):
            bpy.data.objects.remove(obj, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    keep_full_detail_keywords = (
        "face",
        "eye",
        "brow",
        "lash",
        "mouth",
        "ear",
        "hair",
        "crest",
        "nose",
        "lip",
    )

    for obj in meshes:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)

        # Remove subsurf & corrective smooth so base cage is crisp and lightweight
        for mod in list(obj.modifiers):
            if mod.type in ("SUBSURF", "CORRECTIVE_SMOOTH"):
                obj.modifiers.remove(mod)
            elif mod.type == "SOLIDIFY":
                # Apply solidify before joining
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    obj.modifiers.remove(mod)

        # Lightly decimate dense non-facial parts (> 1800 polys) to hit smooth 60fps on Android
        lname = obj.name.lower()
        is_detail = any(k in lname for k in keep_full_detail_keywords)
        if not is_detail and len(obj.data.polygons) > 1800:
            dec = obj.modifiers.new(name="MobileDecimate", type="DECIMATE")
            dec.ratio = 0.45 if len(obj.data.polygons) > 4000 else 0.65
            try:
                bpy.ops.object.modifier_apply(modifier=dec.name)
            except Exception:
                obj.modifiers.remove(dec)

        obj.select_set(False)

    # Ensure every mesh has single ARMATURE modifier pointing to arm_obj
    valid_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for obj in valid_meshes:
        for mod in list(obj.modifiers):
            if mod.type != "ARMATURE":
                obj.modifiers.remove(mod)
        if not any(m.type == "ARMATURE" for m in obj.modifiers):
            mod = obj.modifiers.new(name="Armature", type="ARMATURE")
            mod.object = arm_obj

    # Join all meshes into a single SkinnedMesh to minimize mobile WebGL draw calls
    bpy.ops.object.select_all(action="DESELECT")
    for obj in valid_meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = valid_meshes[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = "Sasuke_Character"
    joined.data.name = "Sasuke_Mesh"

    total_tris = sum(max(1, len(p.vertices) - 2) for p in joined.data.polygons)
    print(
        f"Optimized Sasuke mesh: {len(joined.data.vertices)} verts, "
        f"{len(joined.data.polygons)} polys (~{total_tris} tris), "
        f"{len(joined.data.materials)} material slots"
    )


def reset_pose(arm_obj):
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.scale = (1.0, 1.0, 1.0)


def rot_bone(arm_obj, name, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    pb = arm_obj.pose.bones.get(name)
    if not pb:
        return
    pb.rotation_mode = "QUATERNION"
    e = Euler(
        (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ"
    )
    pb.rotation_quaternion = e.to_quaternion()


def move_bone(arm_obj, name, x=0.0, y=0.0, z=0.0):
    pb = arm_obj.pose.bones.get(name)
    if not pb:
        return
    pb.location = Vector((x, y, z))


def key_all(arm_obj, frame, bone_names):
    for name in bone_names:
        pb = arm_obj.pose.bones.get(name)
        if not pb:
            continue
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        pb.keyframe_insert(data_path="location", frame=frame)


ANIM_BONES = [
    "root",
    "pelvis",
    "spine",
    "chest",
    "neck",
    "head",
    "clavicle.L",
    "upper_arm.L",
    "forearm.L",
    "hand.L",
    "clavicle.R",
    "upper_arm.R",
    "forearm.R",
    "hand.R",
    "thigh.L",
    "shin.L",
    "foot.L",
    "toe.L",
    "thigh.R",
    "shin.R",
    "foot.R",
    "toe.R",
    "wrap_top.L",
    "wrap_hem.L",
    "wrap_top.R",
    "wrap_hem.R",
    "rope_tail_A",
    "rope_tail_A_tip",
    "rope_tail_B",
    "rope_tail_B_tip",
    "prop_sword",
]


def make_action(arm_obj, name, frame_end, key_fn):
    act = bpy.data.actions.new(name=name)
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = act

    for frame, pose_fn in key_fn():
        reset_pose(arm_obj)
        pose_fn()
        key_all(arm_obj, frame, ANIM_BONES)

    # Set linear/smooth cyclic interpolation cleanly
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    arm_obj.animation_data.action = None
    return act


def build_animations(arm_obj):
    # Clear existing actions and NLA tracks
    if arm_obj.animation_data:
        for tr in list(arm_obj.animation_data.nla_tracks):
            arm_obj.animation_data.nla_tracks.remove(tr)
        arm_obj.animation_data.action = None
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act, do_unlink=True)

    # 1. IDLE (frames 1..61, seamless loop)
    def idle_keys():
        def pose(breath):
            b = math.sin(breath * 2.0 * math.pi)
            move_bone(arm_obj, "pelvis", 0.0, b * 0.018, 0.0)
            rot_bone(arm_obj, "pelvis", 2.0, 0.0, 4.0)
            rot_bone(arm_obj, "spine", 3.0 + b * 1.5, 0.0, -2.0)
            rot_bone(arm_obj, "chest", 2.0 + b * 2.0, 0.0, -2.0)
            rot_bone(arm_obj, "head", -3.0 - b * 1.8, 0.0, -4.0)

            # Relaxed ninja stance
            rot_bone(arm_obj, "thigh.L", 5.0, 0.0, 6.0)
            rot_bone(arm_obj, "shin.L", 6.0, 0.0, 0.0)
            rot_bone(arm_obj, "foot.L", -8.0, 0.0, 0.0)

            rot_bone(arm_obj, "thigh.R", -12.0, 0.0, -5.0)
            rot_bone(arm_obj, "shin.R", 14.0, 0.0, 0.0)
            rot_bone(arm_obj, "foot.R", -4.0, 0.0, 0.0)

            # Arms down at sides (localZ +24 on L, -24 on R tucks A-pose down)
            rot_bone(arm_obj, "upper_arm.L", 4.0 + b * 1.5, 0.0, 26.0)
            rot_bone(arm_obj, "forearm.L", -20.0, 0.0, 4.0)
            rot_bone(arm_obj, "upper_arm.R", 10.0 + b * 1.5, 0.0, -24.0)
            rot_bone(arm_obj, "forearm.R", -26.0, 0.0, -4.0)

            # Rope sway
            rot_bone(arm_obj, "rope_tail_A", 5.0 + b * 3.0, 0.0, 4.0)
            rot_bone(arm_obj, "rope_tail_B", 6.0 - b * 3.0, 0.0, -4.0)

        return [
            (1, lambda: pose(0.0)),
            (16, lambda: pose(0.25)),
            (31, lambda: pose(0.5)),
            (46, lambda: pose(0.75)),
            (61, lambda: pose(1.0)),
        ]

    # 2. RUN (frames 1..25, seamless 0.8s sprint cycle)
    def run_keys():
        def pose(phase):
            # phase 0..1: 0 = R leg forward / L leg back; 0.5 = L leg forward / R leg back
            s = math.sin(phase * 2.0 * math.pi)
            c = math.cos(phase * 2.0 * math.pi)
            bob = abs(math.cos(phase * 2.0 * math.pi)) * 0.075 - 0.04

            move_bone(arm_obj, "pelvis", 0.0, bob, 0.0)
            rot_bone(arm_obj, "pelvis", 10.0, s * 8.0, 0.0)
            rot_bone(arm_obj, "spine", 14.0, -s * 6.0, 0.0)
            rot_bone(arm_obj, "chest", 12.0, -s * 8.0, 0.0)
            rot_bone(arm_obj, "head", -26.0, s * 5.0, 0.0)

            # Legs: negative rx = swing forward, positive rx = swing back / knee bend
            r_thigh = -52.0 * c - 6.0
            l_thigh = 52.0 * c - 6.0
            r_shin = max(8.0, 46.0 + 42.0 * s)
            l_shin = max(8.0, 46.0 - 42.0 * s)

            rot_bone(arm_obj, "thigh.R", r_thigh, 0.0, -2.0)
            rot_bone(arm_obj, "shin.R", r_shin, 0.0, 0.0)
            rot_bone(arm_obj, "foot.R", -12.0 - 10.0 * s, 0.0, 0.0)

            rot_bone(arm_obj, "thigh.L", l_thigh, 0.0, 2.0)
            rot_bone(arm_obj, "shin.L", l_shin, 0.0, 0.0)
            rot_bone(arm_obj, "foot.L", -12.0 + 10.0 * s, 0.0, 0.0)

            # Shinobi athletic sprint arms (angled back with energetic pump)
            rot_bone(arm_obj, "upper_arm.L", 28.0 - 26.0 * c, 0.0, 24.0)
            rot_bone(arm_obj, "forearm.L", -62.0 + 15.0 * c, 0.0, 0.0)

            rot_bone(arm_obj, "upper_arm.R", 28.0 + 26.0 * c, 0.0, -24.0)
            rot_bone(arm_obj, "forearm.R", -62.0 - 15.0 * c, 0.0, 0.0)

            # Cloth & rope trail behind
            rot_bone(arm_obj, "wrap_top.L", 12.0 + 6.0 * c, 0.0, 8.0)
            rot_bone(arm_obj, "wrap_top.R", 12.0 - 6.0 * c, 0.0, -8.0)
            rot_bone(arm_obj, "rope_tail_A", 28.0 + 10.0 * s, 0.0, 8.0)
            rot_bone(arm_obj, "rope_tail_A_tip", 18.0, 0.0, 0.0)
            rot_bone(arm_obj, "rope_tail_B", 28.0 - 10.0 * s, 0.0, -8.0)
            rot_bone(arm_obj, "rope_tail_B_tip", 18.0, 0.0, 0.0)

        return [(1 + i * 3, (lambda p=i / 8.0: pose(p))) for i in range(9)]

    # 3. JUMP (frames 1..25, mid-air tucked shinobi leap)
    def jump_keys():
        def pose(t):
            w = math.sin(t * math.pi)
            move_bone(arm_obj, "pelvis", 0.0, 0.06 * w, 0.0)
            rot_bone(arm_obj, "pelvis", 12.0, 0.0, 0.0)
            rot_bone(arm_obj, "spine", 12.0, 0.0, 0.0)
            rot_bone(arm_obj, "chest", 10.0, 0.0, 0.0)
            rot_bone(arm_obj, "head", -18.0, 0.0, 0.0)

            rot_bone(arm_obj, "thigh.R", -68.0 - 8.0 * w, 0.0, -4.0)
            rot_bone(arm_obj, "shin.R", 88.0, 0.0, 0.0)
            rot_bone(arm_obj, "foot.R", 18.0, 0.0, 0.0)

            rot_bone(arm_obj, "thigh.L", 24.0, 0.0, 5.0)
            rot_bone(arm_obj, "shin.L", 48.0, 0.0, 0.0)
            rot_bone(arm_obj, "foot.L", 22.0, 0.0, 0.0)

            rot_bone(arm_obj, "upper_arm.L", 46.0, 0.0, 14.0)
            rot_bone(arm_obj, "forearm.L", -30.0, 0.0, 0.0)
            rot_bone(arm_obj, "upper_arm.R", 46.0, 0.0, -14.0)
            rot_bone(arm_obj, "forearm.R", -30.0, 0.0, 0.0)

            rot_bone(arm_obj, "wrap_top.L", 24.0, 0.0, 14.0)
            rot_bone(arm_obj, "wrap_top.R", 24.0, 0.0, -14.0)
            rot_bone(arm_obj, "rope_tail_A", 42.0, 0.0, 12.0)
            rot_bone(arm_obj, "rope_tail_B", 42.0, 0.0, -12.0)

        return [
            (1, lambda: pose(0.0)),
            (13, lambda: pose(0.5)),
            (25, lambda: pose(1.0)),
        ]

    # 4. SLIDE / LOW SHINOBI DASH (frames 1..25)
    def slide_keys():
        def pose(t):
            # Drop pelvis low along local Y (which is world +Z up -> negative local Y drops height)
            move_bone(arm_obj, "pelvis", 0.0, -0.78, 0.0)
            rot_bone(arm_obj, "pelvis", 18.0, 0.0, 0.0)
            rot_bone(arm_obj, "spine", 26.0, 0.0, 0.0)
            rot_bone(arm_obj, "chest", 24.0, 0.0, 0.0)
            rot_bone(arm_obj, "head", -48.0, 0.0, 0.0)

            # Front sliding leg & tucked trailing leg
            rot_bone(arm_obj, "thigh.R", -82.0, 0.0, -5.0)
            rot_bone(arm_obj, "shin.R", 20.0, 0.0, 0.0)
            rot_bone(arm_obj, "foot.R", -12.0, 0.0, 0.0)

            rot_bone(arm_obj, "thigh.L", -18.0, 0.0, 8.0)
            rot_bone(arm_obj, "shin.L", 105.0, 0.0, 0.0)
            rot_bone(arm_obj, "foot.L", 20.0, 0.0, 0.0)

            # Iconic Shinobi arms swept straight back
            rot_bone(arm_obj, "upper_arm.L", 72.0, 0.0, 18.0)
            rot_bone(arm_obj, "forearm.L", -10.0, 0.0, 0.0)
            rot_bone(arm_obj, "upper_arm.R", 72.0, 0.0, -18.0)
            rot_bone(arm_obj, "forearm.R", -10.0, 0.0, 0.0)

            rot_bone(arm_obj, "rope_tail_A", 50.0, 0.0, 10.0)
            rot_bone(arm_obj, "rope_tail_B", 50.0, 0.0, -10.0)

        return [
            (1, lambda: pose(0.0)),
            (13, lambda: pose(0.5)),
            (25, lambda: pose(1.0)),
        ]

    # 5. VICTORY (frames 1..61, cool ninja pose)
    def victory_keys():
        def pose(t):
            b = math.sin(t * 2.0 * math.pi)
            move_bone(arm_obj, "pelvis", 0.0, b * 0.015, 0.0)
            rot_bone(arm_obj, "pelvis", 0.0, -14.0, 0.0)
            rot_bone(arm_obj, "spine", 2.0 + b * 1.5, 6.0, 0.0)
            rot_bone(arm_obj, "chest", 2.0 + b * 1.5, 8.0, 0.0)
            rot_bone(arm_obj, "head", -4.0, 4.0, 0.0)

            rot_bone(arm_obj, "thigh.L", 4.0, 0.0, 7.0)
            rot_bone(arm_obj, "shin.L", 5.0, 0.0, 0.0)
            rot_bone(arm_obj, "thigh.R", -10.0, 0.0, -6.0)
            rot_bone(arm_obj, "shin.R", 10.0, 0.0, 0.0)

            # Left arm relaxed by side, right arm raised in confident ninja salute
            rot_bone(arm_obj, "upper_arm.L", 8.0, 0.0, 26.0)
            rot_bone(arm_obj, "forearm.L", -24.0, 0.0, 0.0)

            rot_bone(arm_obj, "upper_arm.R", -52.0 + b * 2.0, -10.0, -18.0)
            rot_bone(arm_obj, "forearm.R", -85.0, 0.0, 0.0)

            rot_bone(arm_obj, "rope_tail_A", 8.0 + b * 2.0, 0.0, 5.0)
            rot_bone(arm_obj, "rope_tail_B", 8.0 - b * 2.0, 0.0, -5.0)

        return [
            (1, lambda: pose(0.0)),
            (16, lambda: pose(0.25)),
            (31, lambda: pose(0.5)),
            (46, lambda: pose(0.75)),
            (61, lambda: pose(1.0)),
        ]

    make_action(arm_obj, "Idle", 61, idle_keys)
    make_action(arm_obj, "Run", 25, run_keys)
    make_action(arm_obj, "Jump", 25, jump_keys)
    make_action(arm_obj, "Slide", 25, slide_keys)
    make_action(arm_obj, "Victory", 61, victory_keys)
    reset_pose(arm_obj)


def main():
    arm_obj = bpy.data.objects.get("SASUKE | FK POSE RIG")
    if not arm_obj:
        raise RuntimeError("Armature 'SASUKE | FK POSE RIG' not found")

    fix_materials_for_gltf()
    optimize_meshes(arm_obj)
    build_animations(arm_obj)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=OUTPUT_PATH,
        export_format="GLB",
        use_selection=True,
        export_apply=False,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
    )
    size_kb = os.path.getsize(OUTPUT_PATH) / 1024.0
    print(f"Exported GLB to {OUTPUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()

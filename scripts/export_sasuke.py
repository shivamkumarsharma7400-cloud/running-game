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

        for link in list(nt.links):
            if link.to_node == out and link.to_socket.name == "Surface":
                nt.links.remove(link)
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])


def optimize_meshes(arm_obj):
    """Optimize dense cloth parts for mobile APK size/FPS while preserving face/eye detail."""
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

        for mod in list(obj.modifiers):
            if mod.type in ("SUBSURF", "CORRECTIVE_SMOOTH"):
                obj.modifiers.remove(mod)
            elif mod.type == "SOLIDIFY":
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    obj.modifiers.remove(mod)

        lname = obj.name.lower()
        is_detail = any(k in lname for k in keep_full_detail_keywords)
        if not is_detail and len(obj.data.polygons) > 1200:
            dec = obj.modifiers.new(name="MobileDecimate", type="DECIMATE")
            dec.ratio = 0.35 if len(obj.data.polygons) > 3500 else 0.52
            try:
                bpy.ops.object.modifier_apply(modifier=dec.name)
            except Exception:
                obj.modifiers.remove(dec)

        if len(obj.data.uv_layers) > 0:
            obj.data.uv_layers[0].name = "UVMap"
        obj.select_set(False)

    valid_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    for obj in valid_meshes:
        for mod in list(obj.modifiers):
            if mod.type != "ARMATURE":
                obj.modifiers.remove(mod)
        if not any(m.type == "ARMATURE" for m in obj.modifiers):
            mod = obj.modifiers.new(name="Armature", type="ARMATURE")
            mod.object = arm_obj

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


def rot_bone_world(arm_obj, name, wx_deg=0.0, wy_deg=0.0, wz_deg=0.0):
    """Apply an exact armature-world-space rotation regardless of bone rest roll/splay."""
    pb = arm_obj.pose.bones.get(name)
    if not pb:
        return
    pb.rotation_mode = "QUATERNION"
    r_world = Euler(
        (math.radians(wx_deg), math.radians(wy_deg), math.radians(wz_deg)), "XYZ"
    ).to_matrix()
    m_rest = pb.bone.matrix_local.to_3x3()
    r_local = m_rest.inverted() @ r_world @ m_rest
    pb.rotation_quaternion = r_local.to_quaternion()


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

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.action_frame_start = 1
    strip.action_frame_end = frame_end
    arm_obj.animation_data.action = None
    return act


def build_animations(arm_obj):
    if arm_obj.animation_data:
        for tr in list(arm_obj.animation_data.nla_tracks):
            arm_obj.animation_data.nla_tracks.remove(tr)
        arm_obj.animation_data.action = None
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act, do_unlink=True)

    # 1. IDLE (frames 1..61)
    def idle_keys():
        def pose(breath):
            b = math.sin(breath * 2.0 * math.pi)
            move_bone(arm_obj, "pelvis", 0.0, b * 0.018, 0.0)
            rot_bone_world(arm_obj, "pelvis", 2.0, 0.0, 4.0)
            rot_bone_world(arm_obj, "spine", 3.0 + b * 1.5, 0.0, -2.0)
            rot_bone_world(arm_obj, "chest", 2.0 + b * 2.0, 0.0, -2.0)
            rot_bone_world(arm_obj, "head", -3.0 - b * 1.8, 0.0, -3.0)

            rot_bone_world(arm_obj, "thigh.L", 4.0, 2.0, 0.0)
            rot_bone_world(arm_obj, "shin.L", 6.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.L", -6.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "thigh.R", -10.0, -2.0, 0.0)
            rot_bone_world(arm_obj, "shin.R", 12.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.R", -4.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "upper_arm.L", -2.0 + b * 1.5, 11.0, 0.0)
            rot_bone_world(arm_obj, "forearm.L", -16.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "upper_arm.R", -2.0 + b * 1.5, -11.0, 0.0)
            rot_bone_world(arm_obj, "forearm.R", -16.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "rope_tail_A", 5.0 + b * 3.0, 4.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_B", 6.0 - b * 3.0, -4.0, 0.0)

        return [
            (1, lambda: pose(0.0)),
            (16, lambda: pose(0.25)),
            (31, lambda: pose(0.5)),
            (46, lambda: pose(0.75)),
            (61, lambda: pose(1.0)),
        ]

    # 2. RUN (frames 1..25, pure sagittal world-space leg/foot alignment!)
    def run_keys():
        def pose(phase):
            s = math.sin(phase * 2.0 * math.pi)
            c = math.cos(phase * 2.0 * math.pi)
            bob = abs(math.cos(phase * 2.0 * math.pi)) * 0.07 - 0.035

            move_bone(arm_obj, "pelvis", 0.0, bob, 0.0)
            rot_bone_world(arm_obj, "pelvis", 8.0, 0.0, s * 4.0)
            rot_bone_world(arm_obj, "spine", 14.0, 0.0, -s * 4.0)
            rot_bone_world(arm_obj, "chest", 12.0, 0.0, -s * 6.0)
            rot_bone_world(arm_obj, "head", -24.0, 0.0, s * 4.0)

            r_thigh = -46.0 * c - 6.0
            l_thigh = 46.0 * c - 6.0
            r_shin = max(6.0, 42.0 + 40.0 * s)
            l_shin = max(6.0, 42.0 - 40.0 * s)

            rot_bone_world(arm_obj, "thigh.R", r_thigh, -4.0, 0.0)
            rot_bone_world(arm_obj, "shin.R", r_shin, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.R", -10.0 - 8.0 * s, 0.0, 0.0)

            rot_bone_world(arm_obj, "thigh.L", l_thigh, 4.0, 0.0)
            rot_bone_world(arm_obj, "shin.L", l_shin, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.L", -10.0 + 8.0 * s, 0.0, 0.0)

            rot_bone_world(arm_obj, "upper_arm.L", 22.0 - 28.0 * c, 20.0, 0.0)
            rot_bone_world(arm_obj, "forearm.L", -62.0 + 14.0 * c, 0.0, 0.0)

            rot_bone_world(arm_obj, "upper_arm.R", 22.0 + 28.0 * c, -20.0, 0.0)
            rot_bone_world(arm_obj, "forearm.R", -62.0 - 14.0 * c, 0.0, 0.0)

            rot_bone_world(arm_obj, "wrap_top.L", 12.0 + 5.0 * c, 6.0, 0.0)
            rot_bone_world(arm_obj, "wrap_top.R", 12.0 - 5.0 * c, -6.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_A", 26.0 + 9.0 * s, 6.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_A_tip", 16.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_B", 26.0 - 9.0 * s, -6.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_B_tip", 16.0, 0.0, 0.0)

        return [(1 + i * 3, (lambda p=i / 8.0: pose(p))) for i in range(9)]

    # 3. JUMP (frames 1..25)
    def jump_keys():
        def pose(t):
            w = math.sin(t * math.pi)
            move_bone(arm_obj, "pelvis", 0.0, 0.06 * w, 0.0)
            rot_bone_world(arm_obj, "pelvis", 10.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "spine", 12.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "chest", 10.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "head", -18.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "thigh.R", -62.0 - 8.0 * w, -4.0, 0.0)
            rot_bone_world(arm_obj, "shin.R", 80.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.R", 15.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "thigh.L", 22.0, 4.0, 0.0)
            rot_bone_world(arm_obj, "shin.L", 46.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.L", 16.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "upper_arm.L", 42.0, 14.0, 0.0)
            rot_bone_world(arm_obj, "forearm.L", -30.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "upper_arm.R", 42.0, -14.0, 0.0)
            rot_bone_world(arm_obj, "forearm.R", -30.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "wrap_top.L", 22.0, 10.0, 0.0)
            rot_bone_world(arm_obj, "wrap_top.R", 22.0, -10.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_A", 40.0, 10.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_B", 40.0, -10.0, 0.0)

        return [(1, lambda: pose(0.0)), (13, lambda: pose(0.5)), (25, lambda: pose(1.0))]

    # 4. SLIDE (frames 1..25)
    def slide_keys():
        def pose():
            move_bone(arm_obj, "pelvis", 0.0, -0.78, 0.0)
            rot_bone_world(arm_obj, "pelvis", 18.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "spine", 24.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "chest", 22.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "head", -46.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "thigh.R", -80.0, -4.0, 0.0)
            rot_bone_world(arm_obj, "shin.R", 20.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.R", -12.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "thigh.L", -18.0, 4.0, 0.0)
            rot_bone_world(arm_obj, "shin.L", 98.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "foot.L", 16.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "upper_arm.L", 68.0, 16.0, 0.0)
            rot_bone_world(arm_obj, "forearm.L", -10.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "upper_arm.R", 68.0, -16.0, 0.0)
            rot_bone_world(arm_obj, "forearm.R", -10.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "rope_tail_A", 48.0, 8.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_B", 48.0, -8.0, 0.0)

        return [(1, pose), (13, pose), (25, pose)]

    # 5. VICTORY (frames 1..61)
    def victory_keys():
        def pose(t):
            b = math.sin(t * 2.0 * math.pi)
            move_bone(arm_obj, "pelvis", 0.0, b * 0.015, 0.0)
            rot_bone_world(arm_obj, "pelvis", 0.0, 0.0, -10.0)
            rot_bone_world(arm_obj, "spine", 2.0 + b * 1.5, 0.0, 5.0)
            rot_bone_world(arm_obj, "chest", 2.0 + b * 1.5, 0.0, 7.0)
            rot_bone_world(arm_obj, "head", -4.0, 0.0, 3.0)

            rot_bone_world(arm_obj, "thigh.L", 4.0, 3.0, 0.0)
            rot_bone_world(arm_obj, "shin.L", 6.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "thigh.R", -10.0, -3.0, 0.0)
            rot_bone_world(arm_obj, "shin.R", 10.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "upper_arm.L", 8.0, 22.0, 0.0)
            rot_bone_world(arm_obj, "forearm.L", -24.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "upper_arm.R", -52.0 + b * 2.0, -16.0, -8.0)
            rot_bone_world(arm_obj, "forearm.R", -82.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "rope_tail_A", 8.0 + b * 2.0, 4.0, 0.0)
            rot_bone_world(arm_obj, "rope_tail_B", 8.0 - b * 2.0, -4.0, 0.0)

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

import math
import os
import bpy
from mathutils import Euler, Quaternion, Vector

OUTPUT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "public", "models", "tanjiro.glb")
)
os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)


def fix_materials_for_gltf():
    """Simplify custom turnaround/attribute shader nodes so glTF 2.0 preserves Tanjiro's exact colors & Iris texture."""
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.node_tree:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        if not bsdf or not out:
            continue

        if "Iris" in mat.name:
            img_node = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image), None)
            if img_node:
                for link in list(nt.links):
                    if link.to_node == bsdf and link.to_socket.name == "Base Color":
                        nt.links.remove(link)
                nt.links.new(img_node.outputs["Color"], bsdf.inputs["Base Color"])
        else:
            mix_nodes = [n for n in nt.nodes if n.type == "MIX_RGB"]
            if mix_nodes:
                c1 = tuple(mix_nodes[0].inputs["Color1"].default_value)
                if "Hair paint" in mat.name:
                    c2 = tuple(mix_nodes[0].inputs["Color2"].default_value)
                    blended = tuple(c1[i] * 0.72 + c2[i] * 0.28 for i in range(4))
                    bsdf.inputs["Base Color"].default_value = blended
                else:
                    bsdf.inputs["Base Color"].default_value = c1
                for link in list(nt.links):
                    if link.to_node == bsdf and link.to_socket.name == "Base Color":
                        nt.links.remove(link)

        if "Earrings | red sun" in mat.name:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (0.75, 0.12, 0.08, 1.0)
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = 0.35

        for link in list(nt.links):
            if link.to_node == out and link.to_socket.name == "Surface":
                nt.links.remove(link)
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])


def optimize_and_join_meshes(arm_obj):
    """Remove non-character objects, unify UV layers, ensure ARMATURE modifiers, and join into 1 SkinnedMesh."""
    for obj in list(bpy.data.objects):
        if obj.type in ("CAMERA", "LIGHT", "EMPTY"):
            bpy.data.objects.remove(obj, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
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
        if not any(m.type == "ARMATURE" for m in obj.modifiers):
            mod = obj.modifiers.new(name="Armature", type="ARMATURE")
            mod.object = arm_obj
        if len(obj.data.uv_layers) > 0:
            obj.data.uv_layers[0].name = "UVMap"
        obj.select_set(False)

    valid_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for obj in valid_meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = valid_meshes[0]
    bpy.ops.object.join()

    joined = bpy.context.view_layer.objects.active
    joined.name = "Tanjiro_Character"
    joined.data.name = "Tanjiro_Mesh"

    total_tris = sum(max(1, len(p.vertices) - 2) for p in joined.data.polygons)
    print(
        f"Optimized Tanjiro mesh: {len(joined.data.vertices)} verts, "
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
    "Root",
    "Pelvis",
    "Spine",
    "Chest",
    "Neck",
    "Head",
    "Pendant.L",
    "Pendant.R",
    "Clavicle.L",
    "Upper arm.L",
    "Forearm.L",
    "Hand.L",
    "Clavicle.R",
    "Upper arm.R",
    "Forearm.R",
    "Hand.R",
    "Thigh.L",
    "Shin.L",
    "Foot.L",
    "Toes.L",
    "Thigh.R",
    "Shin.R",
    "Foot.R",
    "Toes.R",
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
            move_bone(arm_obj, "Pelvis", 0.0, b * 0.04, 0.0)
            rot_bone_world(arm_obj, "Pelvis", 2.0, 0.0, 4.0)
            rot_bone_world(arm_obj, "Spine", 3.0 + b * 1.5, 0.0, -2.0)
            rot_bone_world(arm_obj, "Chest", 2.0 + b * 2.0, 0.0, -2.0)
            rot_bone_world(arm_obj, "Head", -3.0 - b * 1.5, 0.0, -3.0)

            rot_bone_world(arm_obj, "Thigh.L", 4.0, 2.0, 0.0)
            rot_bone_world(arm_obj, "Shin.L", 6.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.L", -6.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Thigh.R", -10.0, -2.0, 0.0)
            rot_bone_world(arm_obj, "Shin.R", 12.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.R", -4.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Upper arm.L", -5.0 + b * 1.5, 14.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.L", -20.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Upper arm.R", -5.0 + b * 1.5, -14.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.R", -20.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Pendant.L", 3.0 + b * 4.0, 3.0, 0.0)
            rot_bone_world(arm_obj, "Pendant.R", 3.0 - b * 4.0, -3.0, 0.0)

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
            bob = abs(math.cos(phase * 2.0 * math.pi)) * 0.16 - 0.08

            move_bone(arm_obj, "Pelvis", 0.0, bob, 0.0)
            rot_bone_world(arm_obj, "Pelvis", 8.0, 0.0, s * 4.0)
            rot_bone_world(arm_obj, "Spine", 14.0, 0.0, -s * 4.0)
            rot_bone_world(arm_obj, "Chest", 12.0, 0.0, -s * 6.0)
            rot_bone_world(arm_obj, "Head", -24.0, 0.0, s * 4.0)

            # Legs swing strictly in sagittal plane (+world Y inward tuck ~5 deg to keep knees & feet straight)
            r_thigh = -46.0 * c - 6.0
            l_thigh = 46.0 * c - 6.0
            r_shin = max(6.0, 42.0 + 40.0 * s)
            l_shin = max(6.0, 42.0 - 40.0 * s)

            rot_bone_world(arm_obj, "Thigh.R", r_thigh, -5.0, 0.0)
            rot_bone_world(arm_obj, "Shin.R", r_shin, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.R", -10.0 - 8.0 * s, 0.0, 0.0)

            rot_bone_world(arm_obj, "Thigh.L", l_thigh, 5.0, 0.0)
            rot_bone_world(arm_obj, "Shin.L", l_shin, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.L", -10.0 + 8.0 * s, 0.0, 0.0)

            rot_bone_world(arm_obj, "Upper arm.L", 18.0 - 34.0 * c, 15.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.L", -68.0 + 16.0 * c, 0.0, 0.0)

            rot_bone_world(arm_obj, "Upper arm.R", 18.0 + 34.0 * c, -15.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.R", -68.0 - 16.0 * c, 0.0, 0.0)

            rot_bone_world(arm_obj, "Pendant.L", 26.0 + 8.0 * s, 6.0, 0.0)
            rot_bone_world(arm_obj, "Pendant.R", 26.0 - 8.0 * s, -6.0, 0.0)

        return [(1 + i * 3, (lambda p=i / 8.0: pose(p))) for i in range(9)]

    # 3. JUMP (frames 1..25)
    def jump_keys():
        def pose(t):
            w = math.sin(t * math.pi)
            move_bone(arm_obj, "Pelvis", 0.0, 0.14 * w, 0.0)
            rot_bone_world(arm_obj, "Pelvis", 10.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Spine", 12.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Chest", 10.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Head", -18.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Thigh.R", -62.0 - 8.0 * w, -4.0, 0.0)
            rot_bone_world(arm_obj, "Shin.R", 80.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.R", 15.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Thigh.L", 22.0, 4.0, 0.0)
            rot_bone_world(arm_obj, "Shin.L", 46.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.L", 16.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Upper arm.L", 38.0, 12.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.L", -35.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Upper arm.R", 38.0, -12.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.R", -35.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Pendant.L", 35.0, 8.0, 0.0)
            rot_bone_world(arm_obj, "Pendant.R", 35.0, -8.0, 0.0)

        return [(1, lambda: pose(0.0)), (13, lambda: pose(0.5)), (25, lambda: pose(1.0))]

    # 4. SLIDE (frames 1..25)
    def slide_keys():
        def pose():
            move_bone(arm_obj, "Pelvis", 0.0, -1.75, 0.0)
            rot_bone_world(arm_obj, "Pelvis", 18.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Spine", 24.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Chest", 22.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Head", -46.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Thigh.R", -80.0, -4.0, 0.0)
            rot_bone_world(arm_obj, "Shin.R", 20.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.R", -12.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Thigh.L", -18.0, 4.0, 0.0)
            rot_bone_world(arm_obj, "Shin.L", 98.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Foot.L", 16.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Upper arm.L", 64.0, 14.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.L", -12.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Upper arm.R", 64.0, -14.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.R", -12.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Pendant.L", 44.0, 8.0, 0.0)
            rot_bone_world(arm_obj, "Pendant.R", 44.0, -8.0, 0.0)

        return [(1, pose), (13, pose), (25, pose)]

    # 5. VICTORY (frames 1..61)
    def victory_keys():
        def pose(t):
            b = math.sin(t * 2.0 * math.pi)
            move_bone(arm_obj, "Pelvis", 0.0, b * 0.035, 0.0)
            rot_bone_world(arm_obj, "Pelvis", 0.0, 0.0, -10.0)
            rot_bone_world(arm_obj, "Spine", 2.0 + b * 1.5, 0.0, 5.0)
            rot_bone_world(arm_obj, "Chest", 2.0 + b * 1.5, 0.0, 7.0)
            rot_bone_world(arm_obj, "Head", -4.0, 0.0, 3.0)

            rot_bone_world(arm_obj, "Thigh.L", 4.0, 3.0, 0.0)
            rot_bone_world(arm_obj, "Shin.L", 6.0, 0.0, 0.0)
            rot_bone_world(arm_obj, "Thigh.R", -10.0, -3.0, 0.0)
            rot_bone_world(arm_obj, "Shin.R", 10.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Upper arm.L", 8.0, 16.0, 0.0)
            rot_bone_world(arm_obj, "Forearm.L", -24.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Upper arm.R", -54.0 + b * 2.0, -14.0, -8.0)
            rot_bone_world(arm_obj, "Forearm.R", -82.0, 0.0, 0.0)

            rot_bone_world(arm_obj, "Pendant.L", 6.0 + b * 3.0, 4.0, 0.0)
            rot_bone_world(arm_obj, "Pendant.R", 6.0 - b * 3.0, -4.0, 0.0)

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
    arm_obj = bpy.data.objects.get("RIG | Tanjiro · pose controls")
    if not arm_obj:
        raise RuntimeError("Armature 'RIG | Tanjiro · pose controls' not found")

    fix_materials_for_gltf()
    optimize_and_join_meshes(arm_obj)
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
